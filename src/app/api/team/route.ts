import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCycle } from '@/lib/cycles'
import { eligibility } from '@/lib/eligibility'
import { isResponse, requireEmployee } from '@/lib/auth'

// GET /api/team — overview of everyone in my reporting line (direct and
// indirect reports) for managers and department heads: appraisal progress,
// final score, sign-off stage and goal plan status. Salary and raise data stay
// with HR.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string

  const all = await db.employee.findMany({ where: { active: true }, orderBy: { fullName: 'asc' } })
  const children = new Map<string, typeof all>()
  for (const e of all) {
    if (!e.supervisorId) continue
    children.set(e.supervisorId, [...(children.get(e.supervisorId) ?? []), e])
  }
  // Walk the reporting tree (guarding against accidental cycles).
  const team: { e: (typeof all)[number]; depth: number; managerName: string }[] = []
  const seen = new Set<string>([meId])
  const walk = (managerId: string, managerName: string, depth: number) => {
    for (const c of children.get(managerId) ?? []) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      team.push({ e: c, depth, managerName })
      walk(c.id, c.fullName, depth + 1)
    }
  }
  const me = all.find((e) => e.id === meId)
  walk(meId, me?.fullName ?? '', 1)

  const cycle = await getCurrentCycle()
  const ids = team.map((t) => t.e.id)
  const appraisals = cycle
    ? await db.appraisal.findMany({ where: { period: cycle.label, employeeId: { in: ids } }, include: { reviews: true } })
    : []
  const planningCycles = await db.cycle.findMany({ where: { status: { in: ['PLANNING', 'APPRAISAL'] } }, orderBy: { startDate: 'asc' } })
  const plans = await db.goalPlan.findMany({ where: { employeeId: { in: ids }, cycleId: { in: planningCycles.map((c) => c.id) } } })

  const members: unknown[] = []
  for (const t of team) {
    const a = appraisals.find((x) => x.employeeId === t.e.id)
    const live = a?.reviews.filter((r) => r.status !== 'SKIPPED') ?? []
    const stage = !a
      ? 'NOT_STARTED'
      : a.status === 'DRAFT'
        ? 'DRAFT'
        : a.status === 'SUBMITTED'
          ? 'IN_REVIEW'
          : !a.discussionHeldAt
            ? 'DISCUSSION'
            : !a.employeeAcknowledgedAt
              ? 'ACKNOWLEDGEMENT'
              : !a.nextLevelApprovedAt
                ? 'SIGN_OFF'
                : 'CLOSED'
    members.push({
      id: t.e.id,
      fullName: t.e.fullName,
      position: t.e.position,
      department: t.e.department,
      depth: t.depth,
      managerName: t.managerName,
      eligible: cycle ? (await eligibility(t.e, cycle)).eligible : true,
      stage,
      reviewsDone: live.filter((r) => r.status === 'COMPLETED').length,
      reviewsTotal: live.length,
      finalScore: a?.status === 'COMPLETED' ? a.finalScore : null,
      overallRating: a?.status === 'COMPLETED' ? a.overallRating : null,
      goalPlans: planningCycles.map((c) => ({
        period: c.label.split(' · ')[0],
        status: plans.find((p) => p.cycleId === c.id && p.employeeId === t.e.id)?.status ?? null,
      })),
    })
  }
  return NextResponse.json({ period: cycle?.label ?? null, members })
}
