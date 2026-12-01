import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { averageRatings, type Goal, type Ratings, type SectionComments } from '@/lib/constants'
import { cycleDTO, getOpenAppraisalCycle, parsePlannedGoals } from '@/lib/cycles'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'
import { eligibility } from '@/lib/eligibility'

function parseGoals(raw: string | null | undefined): Goal[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Goal[]) : []
  } catch {
    return []
  }
}

function parseComments(raw: string | null | undefined): SectionComments {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as SectionComments) : {}
  } catch {
    return {}
  }
}

function parseManagerGoalRatings(raw: string | null | undefined): Record<string, number> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}

// My goal plan for a cycle — the approved goals are the ones assessed.
async function goalPlanFor(employeeId: string, cycleId: string) {
  const plan = await db.goalPlan.findUnique({ where: { employeeId_cycleId: { employeeId, cycleId } } })
  if (!plan) return null
  return { status: plan.status, goals: parsePlannedGoals(plan.goals), decidedByName: plan.decidedByName, decidedAt: plan.decidedAt }
}

// GET /api/appraisals — the open appraisal cycle, my approved goal plan for it
// and my appraisal form with the 360° review progress. When no appraisal is
// open, my latest appraisal still in review is returned so I can follow it.
// Always scoped to the signed-in employee.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const employeeId = session.employeeId
  if (!employeeId) return NextResponse.json({ error: 'employeeId is required.' }, { status: 400 })

  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    include: { supervisor: true, supervisees: true },
  })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const cycle = await getOpenAppraisalCycle()
  const goalPlan = cycle ? await goalPlanFor(employeeId, cycle.id) : null
  const appraisal = cycle
    ? await db.appraisal.findUnique({
        where: { employeeId_period: { employeeId, period: cycle.label } },
        include: { reviews: { include: { reviewer: true } } },
      })
    : await db.appraisal.findFirst({
        where: { employeeId, status: 'SUBMITTED' },
        orderBy: { submittedAt: 'desc' },
        include: { reviews: { include: { reviewer: true } } },
      })

  const cycleInfo = cycle ? cycleDTO(cycle) : null
  const eligible = cycle ? await eligibility(employee, cycle) : { eligible: true as const }
  const eligibilityInfo = eligible.eligible ? { eligible: true, reason: null } : { eligible: false, reason: eligible.reason }
  if (!appraisal) return NextResponse.json({ cycle: cycleInfo, goalPlan, eligibility: eligibilityInfo, appraisal: null })

  const supervisorReview = appraisal.reviews.find((r) => r.relationship === 'SUPERVISOR')

  return NextResponse.json({
    cycle: cycleInfo,
    goalPlan,
    eligibility: eligibilityInfo,
    appraisal: {
      id: appraisal.id,
      period: appraisal.period,
      status: appraisal.status,
      selfRatings: JSON.parse(appraisal.selfRatings || '{}') as Ratings,
      selfComments: parseComments(appraisal.selfComments),
      goals: parseGoals(appraisal.goals),
      employeeSummary: appraisal.employeeSummary,
      signature: appraisal.signature,
      // The manager's part of the form is shared with the employee only
      // after the appraisal is finalized (it is reviewed with the employee).
      managerSummary: appraisal.status === 'COMPLETED' ? appraisal.managerSummary : null,
      overallRating: appraisal.status === 'COMPLETED' ? appraisal.overallRating : null,
      managerGoalRatings:
        appraisal.status === 'COMPLETED' ? parseManagerGoalRatings(appraisal.managerGoalRatings) : null,
      submittedAt: appraisal.submittedAt,
      completedAt: appraisal.completedAt,
      finalScore: appraisal.finalScore,
      supervisorSignedAt: supervisorReview?.completedAt ?? null,
      // Development and close-out (discussion → acknowledgement → next level)
      careerGoals: appraisal.careerGoals,
      developmentNeeds: appraisal.developmentNeeds,
      developmentPlan: appraisal.status === 'COMPLETED' ? JSON.parse(appraisal.developmentPlan || '[]') : [],
      discussionHeldAt: appraisal.discussionHeldAt,
      discussionNotes: appraisal.discussionNotes,
      employeeResponse: appraisal.employeeResponse,
      employeeFinalComment: appraisal.employeeFinalComment,
      employeeAcknowledgedAt: appraisal.employeeAcknowledgedAt,
      nextLevelApproverName: appraisal.nextLevelApproverName,
      nextLevelApprovedAt: appraisal.nextLevelApprovedAt,
      reviews: appraisal.reviews.filter((r) => r.status !== 'SKIPPED').map((r) => ({
        id: r.id,
        relationship: r.relationship,
        status: r.status,
        score: appraisal.status === 'COMPLETED' && r.status === 'COMPLETED'
          ? averageRatings(JSON.parse(r.ratings || '{}') as Ratings)
          : null,
        // Per-item ratings by relationship (identity stays confidential — the
        // UI shows them labelled by relationship, never by reviewer name).
        ratings: appraisal.status === 'COMPLETED' && r.status === 'COMPLETED' ? (JSON.parse(r.ratings || '{}') as Ratings) : null,
        comments: appraisal.status === 'COMPLETED' && r.status === 'COMPLETED' ? parseComments(r.comments) : null,
        completedAt: appraisal.status === 'COMPLETED' ? r.completedAt : null,
      })),
    },
  })
}

// POST /api/appraisals — save the self-assessment draft (step-by-step progress).
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const employeeId = session.employeeId as string
  if (body.employeeId && body.employeeId !== employeeId) return forbidden('You can only save your own assessment.')

  const employee = await db.employee.findUnique({ where: { id: employeeId } })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const cycle = await getOpenAppraisalCycle()
  if (!cycle) return NextResponse.json({ error: 'No appraisal is open right now.' }, { status: 409 })

  const existing = await db.appraisal.findUnique({
    where: { employeeId_period: { employeeId, period: cycle.label } },
  })
  if (existing && existing.status !== 'DRAFT')
    return NextResponse.json({ error: 'This assessment has already been submitted.' }, { status: 409 })

  const selfRatings =
    body.selfRatings && typeof body.selfRatings === 'object' ? JSON.stringify(body.selfRatings) : undefined
  const selfComments =
    body.selfComments && typeof body.selfComments === 'object' ? JSON.stringify(body.selfComments) : undefined
  // Goals come from the approved goal plan; the draft only keeps my rating of each.
  const plan = await goalPlanFor(employeeId, cycle.id)
  const goalSelfRatings = (body.goalSelfRatings ?? {}) as Record<string, unknown>
  const goals =
    plan?.status === 'APPROVED'
      ? JSON.stringify(
          plan.goals.map((g) => ({ ...g, selfRating: Number(goalSelfRatings[g.id]) || null }))
        )
      : undefined

  const appraisal = await db.appraisal.upsert({
    where: { employeeId_period: { employeeId, period: cycle.label } },
    create: {
      employeeId,
      period: cycle.label,
      cycleId: cycle.id,
      status: 'DRAFT',
      ...(selfRatings !== undefined ? { selfRatings } : {}),
      ...(selfComments !== undefined ? { selfComments } : {}),
      ...(goals !== undefined ? { goals } : {}),
      employeeSummary: body.employeeSummary ?? null,
    },
    update: {
      ...(selfRatings !== undefined ? { selfRatings } : {}),
      ...(selfComments !== undefined ? { selfComments } : {}),
      ...(goals !== undefined ? { goals } : {}),
      ...(body.employeeSummary !== undefined ? { employeeSummary: body.employeeSummary } : {}),
      ...(body.careerGoals !== undefined ? { careerGoals: String(body.careerGoals ?? '') || null } : {}),
      ...(body.developmentNeeds !== undefined ? { developmentNeeds: String(body.developmentNeeds ?? '') || null } : {}),
    },
  })
  return NextResponse.json({ appraisal: { id: appraisal.id, status: appraisal.status } })
}
