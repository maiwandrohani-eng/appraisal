import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getOpenAppraisalCycle, parsePlannedGoals } from '@/lib/cycles'
import {
  GOAL_OPTIONS,
  RELATIONSHIP_LABELS,
  missingItems,
  type Goal,
  type Ratings,
} from '@/lib/constants'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'
import { eligibility } from '@/lib/eligibility'
import { notify } from '@/lib/notify'

// Pick the eligible candidate with the fewest open review tasks (fairness);
// ties break by employee code for determinism.
async function pickLightest(candidates: { id: string; code: string }[]): Promise<{ id: string; code: string } | null> {
  if (candidates.length === 0) return null
  const open = await db.review.groupBy({
    by: ['reviewerId'],
    where: { reviewerId: { in: candidates.map((c) => c.id) }, status: 'PENDING' },
    _count: { _all: true },
  })
  const load = new Map(open.map((o) => [o.reviewerId, o._count._all]))
  return [...candidates].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.code.localeCompare(b.code))[0]
}

// The goals assessed are exactly the approved, locked goal plan; the employee
// only adds their self-assessment option for each goal.
function rateGoals(planned: ReturnType<typeof parsePlannedGoals>, raw: unknown): { ok: true; goals: Goal[] } | { ok: false; error: string } {
  const ratings = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const goals: Goal[] = []
  for (const [index, g] of planned.entries()) {
    const selfRating = Number(ratings[g.id])
    if (!GOAL_OPTIONS.some((o) => o.value === selfRating))
      return { ok: false, error: `Goal ${index + 1}: please select your self-assessment option (Option 1, 2 or 3).` }
    goals.push({ ...g, selfRating })
  }
  return { ok: true, goals }
}

// POST /api/appraisals/submit — the employee submits the completed
// 360° self-assessment form. It is routed simultaneously to:
//   1. their direct supervisor               (Manager tab)
//   2. one colleague sharing that supervisor  (Subordinate tab, peer review)
//   3. one direct report of the employee      (Subordinate tab, upward review)
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const employeeId = session.employeeId as string
  if (body.employeeId && body.employeeId !== employeeId) return forbidden('You can only submit your own assessment.')

  const employee = await db.employee.findUnique({ where: { id: employeeId } })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })
  const openCycle = await getOpenAppraisalCycle()
  if (openCycle) {
    const eligible = await eligibility(employee, openCycle)
    if (!eligible.eligible) return NextResponse.json({ error: eligible.reason }, { status: 400 })
  }

  // --- Validate the complete form -------------------------------------------
  const ratings = (body.selfRatings ?? {}) as Ratings
  const missing = missingItems(ratings)
  if (missing.length > 0)
    return NextResponse.json(
      { error: `Please rate every item of the form (missing ${missing.length} item(s): ${missing[0]}…).` },
      { status: 400 }
    )

  const cycle = await getOpenAppraisalCycle()
  if (!cycle) return NextResponse.json({ error: 'No appraisal is open right now.' }, { status: 409 })
  const plan = await db.goalPlan.findUnique({ where: { employeeId_cycleId: { employeeId, cycleId: cycle.id } } })
  if (!plan || plan.status !== 'APPROVED')
    return NextResponse.json(
      { error: 'Your goals for this period have not been approved by your supervisor yet — see the Goals tab.' },
      { status: 400 }
    )
  const planned = parsePlannedGoals(plan.goals)
  if (planned.length === 0) return NextResponse.json({ error: 'Your approved goal plan has no goals.' }, { status: 400 })
  const goalsResult = rateGoals(planned, body.goalSelfRatings)
  if (!goalsResult.ok) return NextResponse.json({ error: goalsResult.error }, { status: 400 })

  const employeeSummary = String(body.employeeSummary ?? '').trim() || null
  const signature = String(body.signature ?? '').trim()
  if (signature.length < 2)
    return NextResponse.json({ error: 'Please type your full name to sign and submit.' }, { status: 400 })

  const existing = await db.appraisal.findUnique({
    where: { employeeId_period: { employeeId, period: cycle.label } },
  })
  if (existing && existing.status !== 'DRAFT')
    return NextResponse.json({ error: 'This assessment has already been submitted.' }, { status: 409 })

  // --- Resolve the three simultaneous reviewers -----------------------------
  if (!employee.supervisorId)
    return NextResponse.json({ error: 'Please identify your supervisor in your profile first.' }, { status: 400 })
  const supervisor = await db.employee.findUnique({ where: { id: employee.supervisorId } })
  if (!supervisor) return NextResponse.json({ error: 'Your identified supervisor was not found.' }, { status: 400 })

  const peerCandidates = await db.employee.findMany({
    where: { supervisorId: employee.supervisorId, id: { not: employee.id }, active: true },
    select: { id: true, code: true },
  })
  const superviseeCandidates = await db.employee.findMany({
    where: { supervisorId: employee.id, active: true },
    select: { id: true, code: true },
  })
  const peer = await pickLightest(peerCandidates)
  const supervisee = await pickLightest(superviseeCandidates)

  const now = new Date()
  const form = {
    status: 'SUBMITTED',
    selfRatings: JSON.stringify(ratings),
    selfComments: JSON.stringify(body.selfComments ?? {}),
    goals: JSON.stringify(goalsResult.goals),
    employeeSummary,
    signature,
    careerGoals: String(body.careerGoals ?? '').trim() || null,
    developmentNeeds: String(body.developmentNeeds ?? '').trim() || null,
    submittedAt: now,
  }
  const appraisal = await db.appraisal.upsert({
    where: { employeeId_period: { employeeId, period: cycle.label } },
    create: { employeeId, period: cycle.label, cycleId: cycle.id, ...form },
    update: form,
  })

  // Create all review tasks at once — the three perspectives assess simultaneously.
  const toCreate: { appraisalId: string; reviewerId: string; relationship: string }[] = []
  if (!existing?.id) {
    toCreate.push({ appraisalId: appraisal.id, reviewerId: supervisor.id, relationship: 'SUPERVISOR' })
    if (peer) toCreate.push({ appraisalId: appraisal.id, reviewerId: peer.id, relationship: 'PEER' })
    if (supervisee) toCreate.push({ appraisalId: appraisal.id, reviewerId: supervisee.id, relationship: 'SUPERVISEE' })
  } else {
    const currentReviews = await db.review.findMany({ where: { appraisalId: appraisal.id } })
    const has = new Map(currentReviews.map((r) => [r.relationship, r]))
    if (!has.get('SUPERVISOR')) toCreate.push({ appraisalId: appraisal.id, reviewerId: supervisor.id, relationship: 'SUPERVISOR' })
    if (!has.get('PEER') && peer) toCreate.push({ appraisalId: appraisal.id, reviewerId: peer.id, relationship: 'PEER' })
    if (!has.get('SUPERVISEE') && supervisee)
      toCreate.push({ appraisalId: appraisal.id, reviewerId: supervisee.id, relationship: 'SUPERVISEE' })
  }
  if (toCreate.length > 0) {
    await db.review.createMany({ data: toCreate })
    const label = cycle.label.split(' · ')[0]
    for (const t of toCreate) {
      const role = t.relationship === 'SUPERVISOR' ? 'supervisor' : t.relationship === 'PEER' ? 'colleague' : 'upward'
      await notify(t.reviewerId, {
        kind: 'REVIEW_ASSIGNED',
        title: `New ${role} review: ${employee.fullName}`,
        body: `${employee.fullName} submitted their ${label} self-assessment. Please complete your ${role} review${cycle.reviewDeadline ? ` by ${cycle.reviewDeadline.toISOString().slice(0, 10)}` : ''}.`,
        tab: t.relationship === 'SUPERVISOR' ? 'manager' : 'subordinate',
      })
    }
  }

  const reviews = await db.review.findMany({
    where: { appraisalId: appraisal.id },
    include: { reviewer: true },
  })

  const notApplicable: string[] = []
  if (!peer) notApplicable.push('No colleague shares your supervisor — peer review not applicable.')
  if (!supervisee) notApplicable.push('You have no direct reports — upward review not applicable.')

  return NextResponse.json({
    appraisal: {
      id: appraisal.id,
      status: appraisal.status,
      submittedAt: appraisal.submittedAt,
      period: appraisal.period,
    },
    routedTo: reviews.map((r) => ({
      relationship: r.relationship,
      relationshipLabel: RELATIONSHIP_LABELS[r.relationship] ?? r.relationship,
      reviewerName: r.reviewer.fullName,
      status: r.status,
    })),
    notApplicable,
  })
}
