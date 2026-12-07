import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import type { PlannedGoal } from '@/lib/constants'
import { parsePlannedGoals } from '@/lib/cycles'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'
import { plainLength, plainSnippet } from '@/lib/rich-text'

const PLANNABLE = ['PLANNING', 'APPRAISAL']

// POST /api/goal-plans/team — a supervisor adds or removes goals on a direct
// report's plan (before it is approved):
//   { employeeId, cycleId, action: 'add', description, measurement }
//   { employeeId, cycleId, action: 'edit', goalId, description, measurement }
//   { employeeId, cycleId, action: 'remove', goalId }   (edit/remove: supervisor-added goals only)
// Supervisor-added goals are locked for the employee. The employee still
// submits the plan; the supervisor then approves it as usual.
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const body = await request.json().catch(() => ({}))

  const employee = await db.employee.findUnique({ where: { id: String(body.employeeId ?? '') } })
  if (!employee || !employee.active) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })
  if (employee.supervisorId !== meId) return forbidden('You can only set goals for people who report to you.')

  const cycle = await db.cycle.findUnique({ where: { id: String(body.cycleId ?? '') } })
  if (!cycle) return NextResponse.json({ error: 'Cycle not found.' }, { status: 404 })
  if (!PLANNABLE.includes(cycle.status))
    return NextResponse.json({ error: 'Goal planning for this cycle is closed.' }, { status: 409 })
  const submittedAppraisal = await db.appraisal.findFirst({ where: { employeeId: employee.id, cycleId: cycle.id, status: { not: 'DRAFT' } } })
  if (submittedAppraisal) return NextResponse.json({ error: 'This appraisal is already submitted.' }, { status: 409 })

  const plan = await db.goalPlan.findUnique({ where: { employeeId_cycleId: { employeeId: employee.id, cycleId: cycle.id } } })
  if (plan?.status === 'APPROVED') return NextResponse.json({ error: 'This goal plan is approved and locked.' }, { status: 409 })
  const goals = parsePlannedGoals(plan?.goals)
  const me = await db.employee.findUnique({ where: { id: meId } })
  const label = cycle.label.split(' · ')[0]

  if (body.action === 'add') {
    const description = String(body.description ?? '').trim()
    const measurement = String(body.measurement ?? '').trim()
    if (plainLength(description) < 10) return NextResponse.json({ error: 'Please describe the goal (at least 10 characters).' }, { status: 400 })
    if (plainLength(measurement) < 5)
      return NextResponse.json({ error: 'Please add criteria for measurement (deadlines, deliverables, results).' }, { status: 400 })
    if (goals.length >= 10) return NextResponse.json({ error: 'A maximum of 10 goals is supported.' }, { status: 400 })
    const goal: PlannedGoal = {
      id: `s${Date.now()}`,
      description,
      measurement,
      addedBy: 'SUPERVISOR',
      addedByName: me?.fullName ?? 'Supervisor',
    }
    const next = [...goals, goal]
    await db.goalPlan.upsert({
      where: { employeeId_cycleId: { employeeId: employee.id, cycleId: cycle.id } },
      create: { employeeId: employee.id, cycleId: cycle.id, goals: JSON.stringify(next), status: 'DRAFT' },
      update: { goals: JSON.stringify(next) },
    })
    await audit(session, 'GOAL_ADDED_BY_SUPERVISOR', employee.fullName, `${label} · “${plainSnippet(description, 120)}”`)
    await notify(employee.id, {
      kind: 'GOALS_DECIDED',
      title: `${me?.fullName ?? 'Your supervisor'} added a goal to your ${label} plan`,
      body: `“${plainSnippet(description, 140)}” — open the Goals tab to see it${plan?.status === 'SUBMITTED' ? '' : ' and submit your plan when ready'}.`,
      tab: 'goals',
    })
    return NextResponse.json({ ok: true, goal })
  }

  if (body.action === 'edit') {
    const goal = goals.find((g) => g.id === String(body.goalId ?? ''))
    if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
    if (goal.addedBy !== 'SUPERVISOR')
      return NextResponse.json({ error: 'Only goals you added can be edited — ask the employee to change their own goals.' }, { status: 403 })
    const description = String(body.description ?? '').trim()
    const measurement = String(body.measurement ?? '').trim()
    if (plainLength(description) < 10) return NextResponse.json({ error: 'Please describe the goal (at least 10 characters).' }, { status: 400 })
    if (plainLength(measurement) < 5)
      return NextResponse.json({ error: 'Please add criteria for measurement (deadlines, deliverables, results).' }, { status: 400 })
    const next = goals.map((g) => (g.id === goal.id ? { ...g, description, measurement } : g))
    await db.goalPlan.update({ where: { id: plan!.id }, data: { goals: JSON.stringify(next) } })
    await audit(session, 'GOAL_EDITED_BY_SUPERVISOR', employee.fullName, `${label} · “${plainSnippet(description, 120)}”`)
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'remove') {
    const goal = goals.find((g) => g.id === String(body.goalId ?? ''))
    if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
    if (goal.addedBy !== 'SUPERVISOR')
      return NextResponse.json({ error: 'Only goals you added can be removed — ask the employee to change their own goals.' }, { status: 403 })
    await db.goalPlan.update({ where: { id: plan!.id }, data: { goals: JSON.stringify(goals.filter((g) => g.id !== goal.id)) } })
    await audit(session, 'GOAL_REMOVED_BY_SUPERVISOR', employee.fullName, `${label} · “${plainSnippet(goal.description, 120)}”`)
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
