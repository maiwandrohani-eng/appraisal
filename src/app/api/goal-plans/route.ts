import { NextResponse } from 'next/server'
import { plainLength } from '@/lib/rich-text'
import { db } from '@/lib/db'
import type { PlannedGoal } from '@/lib/constants'
import { cycleDTO, parsePlannedGoals } from '@/lib/cycles'
import { isResponse, requireEmployee } from '@/lib/auth'
import { notify } from '@/lib/notify'

// Goals can be planned (and approved) while a cycle is in goal planning or
// while its appraisal is open — but only until the appraisal is submitted.
const PLANNABLE = ['PLANNING', 'APPRAISAL']

function planDTO(p: {
  checkIns?: { id: string; authorRole: string; authorName: string; progress: string; comment: string | null; createdAt: Date }[]
  id: string
  status: string
  goals: string
  supervisorComment: string | null
  decidedByName: string | null
  submittedAt: Date | null
  decidedAt: Date | null
}) {
  return {
    id: p.id,
    status: p.status,
    goals: parsePlannedGoals(p.goals),
    supervisorComment: p.supervisorComment,
    decidedByName: p.decidedByName,
    submittedAt: p.submittedAt,
    decidedAt: p.decidedAt,
    checkIns: (p.checkIns ?? []).map((c) => ({
      id: c.id,
      authorRole: c.authorRole,
      authorName: c.authorName,
      progress: JSON.parse(c.progress || '{}') as Record<string, string>,
      comment: c.comment,
      createdAt: c.createdAt,
    })),
  }
}

// GET /api/goal-plans — my goal plans for the cycles open for planning, and
// my direct reports' plans (which I approve as their supervisor).
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const employeeId = session.employeeId as string

  const me = await db.employee.findUnique({
    where: { id: employeeId },
    include: { supervisor: true, supervisees: { where: { active: true } } },
  })
  if (!me) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const cycles = await db.cycle.findMany({ where: { status: { in: PLANNABLE } }, orderBy: { startDate: 'asc' } })
  const cycleIds = cycles.map((c) => c.id)
  const people = [me.id, ...me.supervisees.map((s) => s.id)]
  const plans = await db.goalPlan.findMany({
    where: { cycleId: { in: cycleIds }, employeeId: { in: people } },
    include: { checkIns: { orderBy: { createdAt: 'desc' } } },
  })
  const appraisals = await db.appraisal.findMany({
    where: { cycleId: { in: cycleIds }, employeeId: { in: people } },
    select: { employeeId: true, cycleId: true, status: true },
  })
  const planOf = (empId: string, cycleId: string) => plans.find((p) => p.employeeId === empId && p.cycleId === cycleId)
  const appraisalStatus = (empId: string, cycleId: string) =>
    appraisals.find((a) => a.employeeId === empId && a.cycleId === cycleId)?.status ?? null

  const mine = cycles.map((c) => {
    const plan = planOf(me.id, c.id)
    return { cycle: cycleDTO(c), plan: plan ? planDTO(plan) : null, appraisalStatus: appraisalStatus(me.id, c.id) }
  })
  const team = cycles.flatMap((c) =>
    me.supervisees.map((s) => {
      const plan = planOf(s.id, c.id)
      const dto = plan ? planDTO(plan) : null
      const hasPrivateDraftGoals = plan?.status === 'DRAFT' && parsePlannedGoals(plan.goals).some((g) => g.addedBy !== 'SUPERVISOR')
      // An unsubmitted draft stays private to the employee, except the goals
      // the supervisor added.
      if (dto && dto.status === 'DRAFT') dto.goals = dto.goals.filter((g) => g.addedBy === 'SUPERVISOR')
      return {
        cycle: cycleDTO(c),
        employee: { id: s.id, fullName: s.fullName, position: s.position },
        plan: dto,
        hasPrivateDraftGoals,
        appraisalStatus: appraisalStatus(s.id, c.id),
      }
    })
  )

  return NextResponse.json({
    supervisorName: me.supervisor?.fullName ?? null,
    mine,
    team,
    awaitingMyApproval: team.filter((t) => t.plan?.status === 'SUBMITTED').length,
  })
}

// POST /api/goal-plans { cycleId, goals, submit } — save my goal plan as a
// draft, or submit it to my supervisor for approval.
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const employeeId = session.employeeId as string
  const body = await request.json().catch(() => ({}))
  const submit = body.submit === true

  const cycle = await db.cycle.findUnique({ where: { id: String(body.cycleId ?? '') } })
  if (!cycle) return NextResponse.json({ error: 'Cycle not found.' }, { status: 404 })
  if (!PLANNABLE.includes(cycle.status))
    return NextResponse.json({ error: 'Goal planning for this cycle is closed.' }, { status: 409 })

  const existing = await db.goalPlan.findUnique({ where: { employeeId_cycleId: { employeeId, cycleId: cycle.id } } })
  if (existing?.status === 'APPROVED')
    return NextResponse.json({ error: 'Your goals for this cycle are approved and locked.' }, { status: 409 })
  if (existing?.status === 'SUBMITTED')
    return NextResponse.json({ error: 'Your goals are awaiting your supervisor’s approval.' }, { status: 409 })
  const appraisal = await db.appraisal.findFirst({ where: { employeeId, cycleId: cycle.id, status: { not: 'DRAFT' } } })
  if (appraisal) return NextResponse.json({ error: 'Your appraisal for this cycle is already submitted.' }, { status: 409 })

  if (!Array.isArray(body.goals)) return NextResponse.json({ error: 'Goals are required.' }, { status: 400 })
  // Goals the supervisor added are kept exactly as stored — the employee can't
  // change or remove them; the employee's own goals come from the request.
  const supervisorGoals = parsePlannedGoals(existing?.goals).filter((g) => g.addedBy === 'SUPERVISOR')
  const lockedIds = new Set(supervisorGoals.map((g) => g.id))
  const ownGoals: PlannedGoal[] = (body.goals as Record<string, unknown>[])
    .filter((g) => !lockedIds.has(String(g?.id)) && g?.addedBy !== 'SUPERVISOR')
    .map((g, i) => ({
      id: String(g?.id ?? `e${Date.now()}${i}`),
      description: String(g?.description ?? '').trim(),
      measurement: String(g?.measurement ?? '').trim(),
    }))
  const goals: PlannedGoal[] = [...supervisorGoals, ...ownGoals]
  if (goals.length > 10) return NextResponse.json({ error: 'A maximum of 10 goals is supported.' }, { status: 400 })

  if (submit) {
    if (goals.length === 0)
      return NextResponse.json({ error: 'Please add at least one goal before submitting.' }, { status: 400 })
    for (const [i, g] of goals.entries()) {
      if (g.addedBy === 'SUPERVISOR') continue
      if (plainLength(g.description) < 10)
        return NextResponse.json({ error: `Goal ${i + 1}: please describe the goal (at least 10 characters).` }, { status: 400 })
      if (plainLength(g.measurement) < 5)
        return NextResponse.json(
          { error: `Goal ${i + 1}: please add criteria for measurement (deadlines, deliverables, results).` },
          { status: 400 }
        )
    }
    const me = await db.employee.findUnique({ where: { id: employeeId } })
    if (!me?.supervisorId)
      return NextResponse.json({ error: 'Please identify your supervisor in your profile first.' }, { status: 400 })
  }

  const data = {
    goals: JSON.stringify(goals),
    status: submit ? 'SUBMITTED' : (existing?.status ?? 'DRAFT'),
    ...(submit ? { submittedAt: new Date() } : {}),
  }
  const plan = await db.goalPlan.upsert({
    where: { employeeId_cycleId: { employeeId, cycleId: cycle.id } },
    create: { employeeId, cycleId: cycle.id, ...data },
    update: data,
  })
  if (submit) {
    const me = await db.employee.findUnique({ where: { id: employeeId } })
    await notify(me?.supervisorId, {
      kind: 'GOALS_TO_APPROVE',
      title: `Approve ${me?.fullName}'s goals`,
      body: `${me?.fullName} submitted their ${cycle.label.split(' · ')[0]} goal plan (${goals.length} goal${goals.length === 1 ? '' : 's'}) for your approval.`,
      tab: 'goals',
    })
  }
  return NextResponse.json({ plan: planDTO(plan) })
}
