import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { cycleDTO, parsePlannedGoals } from '@/lib/cycles'
import { eligibility } from '@/lib/eligibility'
import { isOverdue } from '@/lib/reminders'
import { isResponse, requireHR } from '@/lib/auth'

// GET /api/hr/goal-plans — every employee's goal plan for the cycles open for
// planning, so HR can follow up and approve on behalf of an unavailable
// supervisor.
export async function GET(request: Request) {
  const session = await requireHR(request)
  if (isResponse(session)) return session

  const cycles = await db.cycle.findMany({ where: { status: { in: ['PLANNING', 'APPRAISAL'] } }, orderBy: { startDate: 'asc' } })
  const employees = await db.employee.findMany({ where: { active: true }, include: { supervisor: true }, orderBy: { fullName: 'asc' } })
  const plans = await db.goalPlan.findMany({ where: { cycleId: { in: cycles.map((c) => c.id) } } })

  const result: unknown[] = []
  for (const c of cycles) {
    const rows: unknown[] = []
    for (const e of employees) {
      if (!(await eligibility(e, c)).eligible) continue
      const p = plans.find((x) => x.cycleId === c.id && x.employeeId === e.id)
      rows.push({
        employee: { id: e.id, fullName: e.fullName, position: e.position, department: e.department },
        supervisorName: e.supervisor?.fullName ?? null,
        supervisorActive: e.supervisor?.active ?? false,
        isMe: e.id === session.employeeId,
        plan: p
          ? {
              id: p.id,
              status: p.status,
              goals: parsePlannedGoals(p.goals),
              submittedAt: p.submittedAt,
              decidedByName: p.decidedByName,
              supervisorComment: p.supervisorComment,
            }
          : null,
        overdue: isOverdue(c.planningDeadline) && p?.status !== 'APPROVED',
      })
    }
    result.push({ cycle: cycleDTO(c), rows })
  }
  return NextResponse.json({ cycles: result })
}
