import { NextResponse } from 'next/server'
import { plainSnippet } from '@/lib/rich-text'
import { db } from '@/lib/db'
import { parsePlannedGoals } from '@/lib/cycles'
import { notify } from '@/lib/notify'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

const STATUSES = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK', 'DONE']

// POST /api/goal-plans/[id]/check-ins { progress: { goalId: status }, comment }
// — a mid-period progress update on an approved goal plan, by the employee or
// their supervisor. The other party is notified.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const plan = await db.goalPlan.findUnique({ where: { id }, include: { employee: true, cycle: true } })
  if (!plan) return NextResponse.json({ error: 'Goal plan not found.' }, { status: 404 })
  const role = plan.employeeId === meId ? 'EMPLOYEE' : plan.employee.supervisorId === meId ? 'SUPERVISOR' : null
  if (!role) return forbidden('Only the employee and their supervisor can add check-ins.')
  if (plan.status !== 'APPROVED') return NextResponse.json({ error: 'Check-ins are for approved goal plans.' }, { status: 409 })
  if (plan.cycle.status === 'CLOSED') return NextResponse.json({ error: 'This cycle is closed.' }, { status: 409 })

  const goals = parsePlannedGoals(plan.goals)
  const raw = (body.progress ?? {}) as Record<string, unknown>
  const progress: Record<string, string> = {}
  for (const g of goals) if (STATUSES.includes(String(raw[g.id]))) progress[g.id] = String(raw[g.id])
  const comment = String(body.comment ?? '').trim() || null
  if (Object.keys(progress).length === 0 && !comment)
    return NextResponse.json({ error: 'Add a status for at least one goal or a comment.' }, { status: 400 })

  const me = await db.employee.findUnique({ where: { id: meId } })
  await db.goalCheckIn.create({
    data: { goalPlanId: id, authorRole: role, authorName: me?.fullName ?? '', progress: JSON.stringify(progress), comment },
  })
  const label = plan.cycle.label.split(' · ')[0]
  await notify(role === 'EMPLOYEE' ? plan.employee.supervisorId : plan.employeeId, {
    kind: 'GOALS_DECIDED',
    title: role === 'EMPLOYEE' ? `${me?.fullName} posted a goal check-in` : `Your supervisor added a goal check-in`,
    body: `${label} progress update${comment ? `: “${plainSnippet(comment, 140)}”` : '.'}`,
    tab: 'goals',
    email: false,
  })
  return NextResponse.json({ ok: true })
}
