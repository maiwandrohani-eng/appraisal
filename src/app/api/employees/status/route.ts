import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { hrStaffIds, notify } from '@/lib/notify'
import { forbidden, isResponse, requireHRorAdmin } from '@/lib/auth'

// POST /api/employees/status { id, active, leftAt? } — HR / admin marks an
// employee as having left (kept for history, can no longer sign in, removed
// from pickers and reviewer selection) or reactivates them.
export async function POST(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const id = String(body.id ?? '')
  const active = body.active === true
  if (session.employeeId === id) return forbidden('You cannot change your own status.')

  const employee = await db.employee.findUnique({ where: { id }, include: { supervisees: { where: { active: true } } } })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  if (!active) {
    const leftAt = body.leftAt ? new Date(body.leftAt) : new Date()
    await db.employee.update({ where: { id }, data: { active: false, leftAt: Number.isNaN(leftAt.getTime()) ? new Date() : leftAt } })
    const pendingReviews = await db.review.count({ where: { reviewerId: id, status: 'PENDING' } })
    const pendingPlans = await db.goalPlan.count({ where: { status: 'SUBMITTED', employee: { supervisorId: id } } })
    await audit(session, 'EMPLOYEE_LEFT', employee.fullName, `left ${leftAt.toISOString().slice(0, 10)}`)
    const followUp = [
      pendingReviews && `${pendingReviews} pending review(s) to reassign`,
      pendingPlans && `${pendingPlans} goal plan(s) awaiting their approval`,
      employee.supervisees.length && `${employee.supervisees.length} direct report(s) need a new supervisor`,
    ].filter(Boolean)
    if (followUp.length) {
      await notify(await hrStaffIds(), {
        kind: 'HR',
        title: `${employee.fullName} has left — follow-up needed`,
        body: `${followUp.join('; ')}.`,
        tab: 'hr',
      })
    }
    return NextResponse.json({ ok: true, followUp })
  }

  await db.employee.update({ where: { id }, data: { active: true, leftAt: null } })
  await audit(session, 'EMPLOYEE_REACTIVATED', employee.fullName)
  return NextResponse.json({ ok: true, followUp: [] })
}
