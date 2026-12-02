import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { parseResources, syncAssignmentsFor } from '@/lib/development'
import { isResponse, requireEmployee } from '@/lib/auth'

type DevAction = { area: string; action: string; support: string; targetDate: string }

// GET /api/development — my development: assignments (programs, trainings,
// tasks and HR feedback), the development plan agreed at my appraisals, and —
// for supervisors — my direct reports' progress.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const me = await db.employee.findUnique({ where: { id: meId }, include: { supervisees: { where: { active: true } } } })
  if (!me) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })
  await syncAssignmentsFor(me)

  const assignments = await db.developmentAssignment.findMany({
    where: { employeeId: meId, item: { status: 'ACTIVE' } },
    include: { item: true },
    orderBy: [{ createdAt: 'desc' }],
  })

  const appraisals = await db.appraisal.findMany({
    where: { employeeId: meId, status: 'COMPLETED', discussionHeldAt: { not: null } },
    orderBy: { completedAt: 'desc' },
    select: { period: true, careerGoals: true, developmentNeeds: true, developmentPlan: true, discussionHeldAt: true },
    take: 4,
  })

  const team = me.supervisees.length
    ? await Promise.all(
        me.supervisees.map(async (s) => {
          await syncAssignmentsFor(s)
          const rows = await db.developmentAssignment.findMany({
            where: { employeeId: s.id, item: { status: 'ACTIVE', category: { not: 'FEEDBACK' } } },
            include: { item: { select: { title: true, dueDate: true, required: true } } },
          })
          return {
            employee: { id: s.id, fullName: s.fullName, position: s.position },
            total: rows.length,
            completed: rows.filter((r) => r.status === 'COMPLETED').length,
            overdue: rows.filter((r) => r.status !== 'COMPLETED' && r.item.dueDate && r.item.dueDate < new Date()).length,
            items: rows.map((r) => ({ title: r.item.title, status: r.status, dueDate: r.item.dueDate, required: r.item.required })),
          }
        })
      )
    : []

  return NextResponse.json({
    assignments: assignments.map((a) => ({
      id: a.id,
      status: a.status,
      employeeNote: a.employeeNote,
      evidenceUrl: a.evidenceUrl,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      item: {
        id: a.item.id,
        title: a.item.title,
        category: a.item.category,
        description: a.item.description,
        resources: parseResources(a.item.resources),
        audience: a.item.audience,
        department: a.item.department,
        dueDate: a.item.dueDate,
        required: a.item.required,
        createdByName: a.item.createdByName,
        createdAt: a.item.createdAt,
      },
    })),
    plans: appraisals.map((a) => ({
      period: a.period,
      careerGoals: a.careerGoals,
      developmentNeeds: a.developmentNeeds,
      actions: JSON.parse(a.developmentPlan || '[]') as DevAction[],
      agreedAt: a.discussionHeldAt,
    })),
    team,
  })
}
