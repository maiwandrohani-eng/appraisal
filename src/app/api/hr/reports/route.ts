import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCycle } from '@/lib/cycles'
import { eligibility } from '@/lib/eligibility'
import { isResponse, requireHR } from '@/lib/auth'

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

// GET /api/hr/reports — analytics for HR: completion and scores by department
// for the current cycle, score trend across cycles and the rating distribution.
export async function GET(request: Request) {
  const session = await requireHR(request)
  if (isResponse(session)) return session

  const cycle = await getCurrentCycle()
  const employees = await db.employee.findMany({ where: { active: true } })
  const appraisals = cycle ? await db.appraisal.findMany({ where: { period: cycle.label } }) : []
  const byEmployee = new Map(appraisals.map((a) => [a.employeeId, a]))

  // --- By department (current cycle) -----------------------------------------
  const depts = new Map<string, { department: string; eligible: number; submitted: number; completed: number; scores: number[] }>()
  for (const e of employees) {
    if (cycle && !(await eligibility(e, cycle)).eligible) continue
    const d = depts.get(e.department) ?? { department: e.department, eligible: 0, submitted: 0, completed: 0, scores: [] }
    d.eligible += 1
    const a = byEmployee.get(e.id)
    if (a && a.status !== 'DRAFT') d.submitted += 1
    if (a?.status === 'COMPLETED') {
      d.completed += 1
      if (a.finalScore != null) d.scores.push(a.finalScore)
    }
    depts.set(e.department, d)
  }
  const byDepartment = [...depts.values()]
    .map((d) => ({
      department: d.department,
      eligible: d.eligible,
      submitted: d.submitted,
      completed: d.completed,
      completionRate: d.eligible ? round((d.completed / d.eligible) * 100, 0) : 0,
      avgScore: d.scores.length ? round(d.scores.reduce((s, x) => s + x, 0) / d.scores.length) : null,
    }))
    .sort((a, b) => a.department.localeCompare(b.department))

  // --- Trend across cycles ----------------------------------------------------
  const cycles = await db.cycle.findMany({ orderBy: { startDate: 'asc' }, include: { appraisals: true } })
  const trend = cycles.map((c) => {
    const done = c.appraisals.filter((a) => a.status === 'COMPLETED' && a.finalScore != null)
    return {
      period: c.label.split(' · ')[0],
      completed: done.length,
      avgScore: done.length ? round(done.reduce((s, a) => s + (a.finalScore ?? 0), 0) / done.length) : null,
      avgRaise: done.length ? round(done.reduce((s, a) => s + (a.approvedRaise ?? a.proposedRaise ?? 0), 0) / done.length, 1) : null,
    }
  })

  // --- Distribution of final scores (current cycle) ---------------------------
  const bands = [
    { band: '< 2.5', min: 0, max: 2.5 },
    { band: '2.5–3.0', min: 2.5, max: 3 },
    { band: '3.0–3.5', min: 3, max: 3.5 },
    { band: '3.5–4.0', min: 3.5, max: 4 },
    { band: '4.0–4.5', min: 4, max: 4.5 },
    { band: '≥ 4.5', min: 4.5, max: 99 },
  ]
  const finals = appraisals.filter((a) => a.status === 'COMPLETED' && a.finalScore != null).map((a) => a.finalScore as number)
  const distribution = bands.map((b) => ({ band: b.band, count: finals.filter((f) => f >= b.min && f < b.max).length }))

  const disagreements = appraisals.filter((a) => a.employeeResponse && a.employeeResponse !== 'AGREE').length

  return NextResponse.json({
    period: cycle?.label ?? null,
    byDepartment,
    trend,
    distribution,
    totals: {
      eligible: byDepartment.reduce((s, d) => s + d.eligible, 0),
      completed: byDepartment.reduce((s, d) => s + d.completed, 0),
      disagreements,
    },
  })
}
