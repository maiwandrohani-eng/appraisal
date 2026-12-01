import { NextResponse } from 'next/server'
import { getTopLevelIds } from '@/lib/org'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'

// GET /api/auth/lookup?q=… — public, minimal directory search used by the
// first-time activation screen ("find your name and continue"). Returns only
// names/positions of employees who have NOT activated an account yet —
// never appraisal data.
export async function GET(request: Request) {
  await ensureSeeded()
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get('q') ?? '').trim().toLowerCase()

  const employees = await db.employee.findMany({
    where: { user: null, active: true },
    include: { supervisor: true },
    orderBy: { fullName: 'asc' },
  })
  const employeesAll = await db.employee.findMany({
    where: { active: true },
    select: { id: true, fullName: true, position: true },
    orderBy: { fullName: 'asc' },
  })

  const topLevel = await getTopLevelIds()
  const matches = employees
    .filter((e) =>
      q.length === 0
        ? true
        : e.fullName.toLowerCase().includes(q) || e.email.toLowerCase().includes(q)
    )
    .slice(0, 8)
    .map((e) => ({
      id: e.id,
      fullName: e.fullName,
      position: e.position,
      department: e.department,
      email: e.email,
      supervisorName: e.supervisor?.fullName ?? null,
      supervisorId: e.supervisorId,
      topLevel: topLevel.has(e.id),
    }))

  return NextResponse.json({
    matches,
    // Minimal supervisor options (names only) so a new hire can complete
    // their reporting line during activation.
    supervisors: employeesAll.map((e) => ({ id: e.id, fullName: e.fullName, position: e.position })),
  })
}
