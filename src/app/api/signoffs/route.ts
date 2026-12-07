import { NextResponse } from 'next/server'
import { plainLength } from '@/lib/rich-text'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { hrStaffIds, notify } from '@/lib/notify'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

// Close-out of a finalized appraisal, in order:
//   1. discussion   — the supervisor holds the appraisal discussion, records
//                     notes and the agreed development plan
//   2. acknowledge  — the employee responds (agree / partly / disagree),
//                     comments and acknowledges
//   3. approve      — the next-level supervisor (supervisor's supervisor)
//                     signs; HR signs when there is no active next level

type DevAction = { area: string; action: string; support: string; targetDate: string }

const include = { employee: { include: { supervisor: { include: { supervisor: true } } } } }
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>
const load = (id: string) => db.appraisal.findUnique({ where: { id }, include })

function nextLevelOf(a: Loaded) {
  const next = a.employee.supervisor?.supervisor
  return next && next.active ? next : null
}

function itemDTO(a: Loaded) {
  return {
    id: a.id,
    period: a.period,
    employee: { id: a.employee.id, fullName: a.employee.fullName, position: a.employee.position },
    supervisorName: a.employee.supervisor?.fullName ?? null,
    finalScore: a.finalScore,
    overallRating: a.overallRating,
    completedAt: a.completedAt,
    careerGoals: a.careerGoals,
    developmentNeeds: a.developmentNeeds,
    developmentPlan: JSON.parse(a.developmentPlan || '[]') as DevAction[],
    discussionHeldAt: a.discussionHeldAt,
    discussionNotes: a.discussionNotes,
    employeeResponse: a.employeeResponse,
    employeeFinalComment: a.employeeFinalComment,
    employeeAcknowledgedAt: a.employeeAcknowledgedAt,
    nextLevelApproverName: a.nextLevelApproverName,
    nextLevelComment: a.nextLevelComment,
    nextLevelApprovedAt: a.nextLevelApprovedAt,
  }
}

// GET /api/signoffs — appraisals waiting for my sign-off (and recent ones I signed).
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const me = await db.employee.findUnique({ where: { id: meId } })

  const asSupervisor = await db.appraisal.findMany({
    where: { status: 'COMPLETED', employee: { supervisorId: meId } },
    include,
    orderBy: { completedAt: 'desc' },
  })
  const asNextLevel = await db.appraisal.findMany({
    where: { status: 'COMPLETED', employeeAcknowledgedAt: { not: null }, employee: { supervisor: { supervisorId: meId } } },
    include,
    orderBy: { completedAt: 'desc' },
  })
  // HR signs for appraisals with no active next-level supervisor.
  const hrFallback = me?.isHR
    ? (
        await db.appraisal.findMany({
          where: { status: 'COMPLETED', employeeAcknowledgedAt: { not: null }, nextLevelApprovedAt: null, employeeId: { not: meId } },
          include,
        })
      ).filter((a) => !nextLevelOf(a))
    : []

  const supervisorItems = asSupervisor.map(itemDTO)
  const nextItems = [...asNextLevel, ...hrFallback.filter((h) => !asNextLevel.some((a) => a.id === h.id))].map(itemDTO)
  return NextResponse.json({
    asSupervisor: supervisorItems,
    asNextLevel: nextItems,
    pending:
      supervisorItems.filter((a) => !a.discussionHeldAt).length + nextItems.filter((a) => !a.nextLevelApprovedAt).length,
  })
}

export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const body = await request.json().catch(() => ({}))
  const a = await load(String(body.appraisalId ?? ''))
  if (!a) return NextResponse.json({ error: 'Appraisal not found.' }, { status: 404 })
  if (a.status !== 'COMPLETED')
    return NextResponse.json({ error: 'The appraisal is not finalized yet.' }, { status: 409 })
  const label = a.period.split(' · ')[0]
  const me = await db.employee.findUnique({ where: { id: meId } })

  // ---- 1. Discussion (supervisor) ------------------------------------------
  if (body.action === 'discussion') {
    if (a.employee.supervisorId !== meId) return forbidden('Only the employee’s supervisor records the discussion.')
    if (a.discussionHeldAt) return NextResponse.json({ error: 'The discussion is already recorded.' }, { status: 409 })
    const notes = String(body.notes ?? '').trim()
    if (plainLength(notes) < 10) return NextResponse.json({ error: 'Please summarize the discussion (at least 10 characters).' }, { status: 400 })
    const plan: DevAction[] = (Array.isArray(body.developmentPlan) ? body.developmentPlan : [])
      .map((d: Record<string, unknown>) => ({
        area: String(d?.area ?? '').trim(),
        action: String(d?.action ?? '').trim(),
        support: String(d?.support ?? '').trim(),
        targetDate: String(d?.targetDate ?? '').trim(),
      }))
      .filter((d: DevAction) => d.area || d.action)
      .slice(0, 10)
    if (plan.some((d) => !d.area || !d.action))
      return NextResponse.json({ error: 'Each development action needs an area and an action.' }, { status: 400 })
    await db.appraisal.update({
      where: { id: a.id },
      data: { discussionHeldAt: new Date(), discussionNotes: notes, developmentPlan: JSON.stringify(plan) },
    })
    await audit(session, 'APPRAISAL_DISCUSSED', a.employee.fullName, `${label} · ${plan.length} development action(s)`)
    await notify(a.employeeId, {
      kind: 'SIGNOFF',
      title: `Acknowledge your ${label} appraisal`,
      body: `${me?.fullName ?? 'Your supervisor'} recorded your appraisal discussion. Please add your comments and acknowledge it.`,
      tab: 'self',
    })
    return NextResponse.json({ ok: true })
  }

  // ---- 2. Acknowledgement (employee) ------------------------------------------
  if (body.action === 'acknowledge') {
    if (a.employeeId !== meId) return forbidden('Only the employee can acknowledge their appraisal.')
    if (!a.discussionHeldAt)
      return NextResponse.json({ error: 'Your supervisor has not recorded the discussion yet.' }, { status: 409 })
    if (a.employeeAcknowledgedAt) return NextResponse.json({ error: 'Already acknowledged.' }, { status: 409 })
    const response = String(body.response ?? '')
    if (!['AGREE', 'PARTLY', 'DISAGREE'].includes(response))
      return NextResponse.json({ error: 'Please say whether you agree with the appraisal.' }, { status: 400 })
    const comment = String(body.comment ?? '').trim() || null
    if (response !== 'AGREE' && !comment)
      return NextResponse.json({ error: 'Please explain what you disagree with.' }, { status: 400 })
    await db.appraisal.update({
      where: { id: a.id },
      data: { employeeResponse: response, employeeFinalComment: comment, employeeAcknowledgedAt: new Date() },
    })
    await audit(session, 'APPRAISAL_ACKNOWLEDGED', a.employee.fullName, `${label} · ${response.toLowerCase()}`)
    const next = nextLevelOf(a)
    await notify(next ? next.id : await hrStaffIds([a.employeeId]), {
      kind: 'SIGNOFF',
      title: `Sign off ${a.employee.fullName}'s appraisal`,
      body: `${a.employee.fullName} acknowledged their ${label} appraisal${response === 'AGREE' ? '' : ` and ${response === 'DISAGREE' ? 'disagrees' : 'partly agrees'}`}. Your next-level sign-off is needed.`,
      tab: 'signoffs',
    })
    if (response !== 'AGREE') {
      await notify(await hrStaffIds([a.employeeId]), {
        kind: 'HR',
        title: `${a.employee.fullName} ${response === 'DISAGREE' ? 'disagrees with' : 'partly agrees with'} their appraisal`,
        body: `Comment: “${comment}”. Review it on the HR dashboard.`,
        tab: 'hr',
      })
    }
    return NextResponse.json({ ok: true })
  }

  // ---- 3. Next-level approval -----------------------------------------------
  if (body.action === 'approve') {
    const next = nextLevelOf(a)
    const allowed = next ? next.id === meId : !!me?.isHR && a.employeeId !== meId
    if (!allowed) return forbidden('Only the next-level supervisor (or HR, when there is none) signs off.')
    if (!a.employeeAcknowledgedAt)
      return NextResponse.json({ error: 'The employee has not acknowledged the appraisal yet.' }, { status: 409 })
    if (a.nextLevelApprovedAt) return NextResponse.json({ error: 'Already signed off.' }, { status: 409 })
    const name = next ? (me?.fullName ?? '') : `${me?.fullName} (HR)`
    await db.appraisal.update({
      where: { id: a.id },
      data: { nextLevelApproverName: name, nextLevelComment: String(body.comment ?? '').trim() || null, nextLevelApprovedAt: new Date() },
    })
    await audit(session, 'APPRAISAL_SIGNED_OFF', a.employee.fullName, label)
    await notify(a.employeeId, {
      kind: 'SIGNOFF',
      title: `Your ${label} appraisal is signed off`,
      body: `${name} completed the final sign-off. Your appraisal is closed.`,
      tab: 'history',
    })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
