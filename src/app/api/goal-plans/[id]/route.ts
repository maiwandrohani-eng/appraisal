import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { forbidden, isResponse, requireSession } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'
import { parsePlannedGoals } from '@/lib/cycles'

// POST /api/goal-plans/[id] { action: 'approve' | 'return', comment } — the
// employee's supervisor approves a submitted plan, or directly approves a
// draft containing only supervisor-authored goals (it is then locked
// and becomes the goals assessed in that cycle's appraisal) or returns it
// with a comment so the employee can revise and resubmit. HR can decide on
// the supervisor's behalf when the supervisor is unavailable.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const plan = await db.goalPlan.findUnique({ where: { id }, include: { employee: true, cycle: true } })
  if (!plan) return NextResponse.json({ error: 'Goal plan not found.' }, { status: 404 })
  const isSupervisor = !!session.employeeId && plan.employee.supervisorId === session.employeeId
  const isHRFallback = session.role === 'HR' && plan.employeeId !== session.employeeId
  if (!isSupervisor && !isHRFallback) return forbidden('Only the employee’s supervisor can approve their goals.')
  const action = String(body.action ?? '')
  const directSupervisorApproval = action === 'approve' && isSupervisor && plan.status === 'DRAFT'
  if (plan.status !== 'SUBMITTED' && !directSupervisorApproval)
    return NextResponse.json({ error: 'This goal plan is not awaiting approval.' }, { status: 409 })
  if (plan.cycle.status === 'CLOSED')
    return NextResponse.json({ error: 'This cycle is closed.' }, { status: 409 })

  const me = session.employeeId ? await db.employee.findUnique({ where: { id: session.employeeId } }) : null
  const deciderName = isSupervisor ? (me?.fullName ?? null) : `${me?.fullName ?? 'HR'} (HR, on behalf of the supervisor)`
  const comment = String(body.comment ?? '').trim() || null
  if (action !== 'approve' && action !== 'return') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  if (directSupervisorApproval) {
    const goals = parsePlannedGoals(plan.goals)
    if (goals.length === 0 || goals.some((goal) => goal.addedBy !== 'SUPERVISOR'))
      return NextResponse.json({ error: 'Add at least one supervisor goal before approving this draft.' }, { status: 409 })
  }
  if (action === 'return' && !comment)
    return NextResponse.json({ error: 'Please tell the employee what to change.' }, { status: 400 })

  const submittedAppraisal = await db.appraisal.findFirst({ where: { employeeId: plan.employeeId, cycleId: plan.cycleId, status: { not: 'DRAFT' } } })
  if (submittedAppraisal)
    return NextResponse.json({ error: 'This appraisal is already submitted.' }, { status: 409 })

  await db.goalPlan.update({
    where: { id },
    data: {
      status: action === 'approve' ? 'APPROVED' : 'RETURNED',
      supervisorComment: comment,
      decidedByName: deciderName,
      decidedAt: new Date(),
    },
  })
  const label = plan.cycle.label.split(' · ')[0]
  await audit(
    session,
    action === 'approve' ? 'GOALS_APPROVED' : 'GOALS_RETURNED',
    plan.employee.fullName,
    `${label}${isSupervisor ? '' : ' · by HR on behalf of the supervisor'}${comment ? ` · “${comment}”` : ''}`
  )
  await notify(plan.employeeId, {
    kind: 'GOALS_DECIDED',
    title: action === 'approve' ? `Your ${label} goals are approved` : `Your ${label} goals were returned`,
    body:
      action === 'approve'
        ? `${deciderName} approved your goal plan. It is now locked and will be assessed in your ${label} appraisal.`
        : `${deciderName} asked for changes: “${comment}”. Please revise and resubmit in the Goals tab.`,
    tab: 'goals',
  })
  return NextResponse.json({ ok: true, status: action === 'approve' ? 'APPROVED' : 'RETURNED' })
}
