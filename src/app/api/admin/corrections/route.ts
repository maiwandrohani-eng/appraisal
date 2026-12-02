import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCycle } from '@/lib/cycles'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'
import { forbidden, isResponse, requireHRorAdmin } from '@/lib/auth'

// Corrections for mistakes (HR and administrators). Every action needs a
// reason, notifies the people affected and is written to the audit log.
// Lists show names and statuses only — never scores or answers.

const CLEARED_RESULT = {
  finalScore: null,
  proposedRaise: null,
  completedAt: null,
  discussionHeldAt: null,
  discussionNotes: null,
  developmentPlan: null,
  employeeResponse: null,
  employeeFinalComment: null,
  employeeAcknowledgedAt: null,
  nextLevelApproverName: null,
  nextLevelComment: null,
  nextLevelApprovedAt: null,
  approvedRaise: null,
  raiseStatus: null,
  raiseNote: null,
  raiseDecidedBy: null,
  raiseDecidedAt: null,
}
const CLEARED_MANAGER_PART = { managerGoalRatings: null, managerSummary: null, overallRating: null, managerSignature: null }
const ROLE = (r: string) => (r === 'SUPERVISOR' ? 'supervisor' : r === 'PEER' ? 'colleague' : 'upward')

// GET /api/admin/corrections?period=<label> — appraisals and goal plans of a period.
export async function GET(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const { searchParams } = new URL(request.url)
  const cycles = await db.cycle.findMany({ orderBy: { startDate: 'desc' } })
  const current = await getCurrentCycle()
  const label = searchParams.get('period') || current?.label || cycles[0]?.label || ''
  const cycle = cycles.find((c) => c.label === label) ?? null

  const appraisals = await db.appraisal.findMany({
    where: { period: label },
    include: { employee: true, reviews: { include: { reviewer: { select: { fullName: true } } } } },
    orderBy: { employee: { fullName: 'asc' } },
  })
  const plans = cycle
    ? await db.goalPlan.findMany({ where: { cycleId: cycle.id }, include: { employee: true }, orderBy: { employee: { fullName: 'asc' } } })
    : []

  return NextResponse.json({
    periods: cycles.map((c) => ({ label: c.label, status: c.status })),
    period: label,
    appraisals: appraisals.map((a) => ({
      id: a.id,
      employee: { id: a.employee.id, fullName: a.employee.fullName, position: a.employee.position, department: a.employee.department },
      isMine: a.employeeId === session.employeeId,
      status: a.status,
      submittedAt: a.submittedAt,
      completedAt: a.completedAt,
      signoffStarted: !!a.discussionHeldAt,
      raiseDecided: !!a.raiseStatus,
      reviews: a.reviews.map((r) => ({ id: r.id, relationship: r.relationship, status: r.status, reviewerName: r.reviewer.fullName })),
    })),
    goalPlans: plans.map((p) => ({
      id: p.id,
      employee: { id: p.employee.id, fullName: p.employee.fullName, position: p.employee.position },
      isMine: p.employeeId === session.employeeId,
      status: p.status,
      goals: (JSON.parse(p.goals || '[]') as unknown[]).length,
      appraisalSubmitted: appraisals.some((a) => a.employeeId === p.employeeId && a.status !== 'DRAFT'),
    })),
  })
}

// POST /api/admin/corrections { target, action, id, reviewId?, reason }
//   target 'appraisal': return-to-employee | reopen-review | reset-signoff | delete
//   target 'goal-plan': reopen | delete
export async function POST(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const reason = String(body.reason ?? '').trim()
  if (reason.length < 5) return NextResponse.json({ error: 'Please give a reason (it is recorded in the audit log).' }, { status: 400 })
  const action = String(body.action ?? '')

  if (body.target === 'goal-plan') {
    const plan = await db.goalPlan.findUnique({ where: { id: String(body.id ?? '') }, include: { employee: true, cycle: true } })
    if (!plan) return NextResponse.json({ error: 'Goal plan not found.' }, { status: 404 })
    if (plan.employeeId === session.employeeId) return forbidden('You cannot correct your own goal plan.')
    const label = plan.cycle.label.split(' · ')[0]
    const appraisal = await db.appraisal.findFirst({ where: { employeeId: plan.employeeId, cycleId: plan.cycleId } })
    if (appraisal && appraisal.status !== 'DRAFT')
      return NextResponse.json(
        { error: 'The appraisal using these goals is already submitted. Send the appraisal back to the employee first.' },
        { status: 409 }
      )
    if (action === 'reopen') {
      if (plan.status === 'DRAFT') return NextResponse.json({ error: 'This plan is already open for editing.' }, { status: 409 })
      await db.goalPlan.update({ where: { id: plan.id }, data: { status: 'DRAFT', decidedAt: null, decidedByName: null, supervisorComment: null } })
      await audit(session, 'GOAL_PLAN_REOPENED', plan.employee.fullName, `${label} · ${reason}`)
      await notify(plan.employeeId, {
        kind: 'GOALS_DECIDED',
        title: `Your ${label} goal plan was reopened`,
        body: `HR reopened your goal plan so it can be corrected: “${reason}”. Edit it in the Goals tab and submit it again.`,
        tab: 'goals',
      })
      return NextResponse.json({ ok: true })
    }
    if (action === 'delete') {
      if (appraisal) await db.appraisal.update({ where: { id: appraisal.id }, data: { goals: null } })
      await db.goalPlan.delete({ where: { id: plan.id } })
      await audit(session, 'GOAL_PLAN_DELETED', plan.employee.fullName, `${label} · ${reason}`)
      await notify(plan.employeeId, {
        kind: 'GOALS_DECIDED',
        title: `Your ${label} goal plan was removed`,
        body: `HR removed your goal plan: “${reason}”. Please plan your goals again in the Goals tab.`,
        tab: 'goals',
      })
      return NextResponse.json({ ok: true })
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  // ---- Appraisals -------------------------------------------------------------
  const a = await db.appraisal.findUnique({ where: { id: String(body.id ?? '') }, include: { employee: true, reviews: true } })
  if (!a) return NextResponse.json({ error: 'Appraisal not found.' }, { status: 404 })
  if (a.employeeId === session.employeeId) return forbidden('You cannot correct your own appraisal.')
  const label = a.period.split(' · ')[0]
  const reviewerIds = a.reviews.filter((r) => r.status === 'PENDING' || r.status === 'COMPLETED').map((r) => r.reviewerId)

  if (action === 'return-to-employee') {
    if (a.status === 'DRAFT') return NextResponse.json({ error: 'The employee has not submitted it yet.' }, { status: 409 })
    await db.$transaction([
      db.review.deleteMany({ where: { appraisalId: a.id } }),
      db.appraisal.update({
        where: { id: a.id },
        data: { status: 'DRAFT', submittedAt: null, signature: null, ...CLEARED_RESULT, ...CLEARED_MANAGER_PART },
      }),
    ])
    await audit(session, 'APPRAISAL_RETURNED_TO_EMPLOYEE', a.employee.fullName, `${label} · ${reason}`)
    await notify(a.employeeId, {
      kind: 'RESULT',
      title: `Your ${label} self-assessment was returned to you`,
      body: `HR returned it so you can correct it: “${reason}”. Your answers are kept — review them and submit again.`,
      tab: 'self',
    })
    await notify(reviewerIds, {
      kind: 'REVIEW_ASSIGNED',
      title: `Review of ${a.employee.fullName} cancelled`,
      body: `${a.employee.fullName}'s self-assessment was returned for correction. You'll get a new review request when it is resubmitted.`,
      tab: 'manager',
    })
    return NextResponse.json({ ok: true })
  }

  if (action === 'reopen-review') {
    const review = a.reviews.find((r) => r.id === String(body.reviewId ?? ''))
    if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 })
    if (review.status !== 'COMPLETED') return NextResponse.json({ error: 'Only a completed review can be reopened.' }, { status: 409 })
    await db.$transaction([
      db.review.update({ where: { id: review.id }, data: { status: 'PENDING', completedAt: null, createdAt: new Date() } }),
      db.appraisal.update({
        where: { id: a.id },
        data: { status: 'SUBMITTED', ...CLEARED_RESULT, ...(review.relationship === 'SUPERVISOR' ? CLEARED_MANAGER_PART : {}) },
      }),
    ])
    await audit(session, 'REVIEW_REOPENED', a.employee.fullName, `${label} · ${ROLE(review.relationship)} review · ${reason}`)
    await notify(review.reviewerId, {
      kind: 'REVIEW_ASSIGNED',
      title: `Please redo your ${ROLE(review.relationship)} review of ${a.employee.fullName}`,
      body: `HR reopened your review so it can be corrected: “${reason}”.`,
      tab: review.relationship === 'SUPERVISOR' ? 'manager' : 'subordinate',
    })
    return NextResponse.json({ ok: true })
  }

  if (action === 'reset-signoff') {
    if (a.status !== 'COMPLETED' || !a.discussionHeldAt)
      return NextResponse.json({ error: 'The discussion and sign-off have not started.' }, { status: 409 })
    await db.appraisal.update({
      where: { id: a.id },
      data: {
        discussionHeldAt: null,
        discussionNotes: null,
        developmentPlan: null,
        employeeResponse: null,
        employeeFinalComment: null,
        employeeAcknowledgedAt: null,
        nextLevelApproverName: null,
        nextLevelComment: null,
        nextLevelApprovedAt: null,
      },
    })
    await audit(session, 'SIGNOFF_RESET', a.employee.fullName, `${label} · ${reason}`)
    await notify([a.employeeId, a.employee.supervisorId], {
      kind: 'SIGNOFF',
      title: `${a.employee.fullName}'s ${label} discussion and sign-off were restarted`,
      body: `HR restarted the close-out so it can be redone: “${reason}”.`,
      tab: 'signoffs',
    })
    return NextResponse.json({ ok: true })
  }

  if (action === 'delete') {
    await db.appraisal.delete({ where: { id: a.id } })
    await audit(session, 'APPRAISAL_DELETED', a.employee.fullName, `${label} · status was ${a.status.toLowerCase()} · ${reason}`)
    await notify(a.employeeId, {
      kind: 'RESULT',
      title: `Your ${label} appraisal was removed`,
      body: `HR removed it: “${reason}”. You can start your self-assessment again.`,
      tab: 'self',
    })
    if (reviewerIds.length)
      await notify(reviewerIds, {
        kind: 'REVIEW_ASSIGNED',
        title: `Review of ${a.employee.fullName} cancelled`,
        body: `${a.employee.fullName}'s appraisal was removed by HR.`,
        tab: 'manager',
      })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
