import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { createCycle, cycleDTO } from '@/lib/cycles'
import { isResponse, requireHRorAdmin, requireSession } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'

const short = (label: string) => label.split(' · ')[0]
const fmt = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
async function everyone() {
  return (await db.employee.findMany({ where: { active: true }, select: { id: true } })).map((e) => e.id)
}
async function announcePlanning(cycle: { label: string; planningDeadline?: Date | null }) {
  await notify(await everyone(), {
    kind: 'CYCLE',
    title: `Goal planning is open for ${short(cycle.label)}`,
    body: `Plan your goals and targets for ${cycle.label} and submit them to your supervisor${cycle.planningDeadline ? ` by ${fmt(cycle.planningDeadline)}` : ''}.`,
    tab: 'goals',
  })
}

// GET /api/cycles — every appraisal cycle, newest first (any signed-in user).
export async function GET(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  const cycles = await db.cycle.findMany({
    orderBy: { startDate: 'desc' },
    include: {
      _count: { select: { appraisals: true } },
      goalPlans: { select: { status: true } },
    },
  })
  const employees = await db.employee.count()
  return NextResponse.json({
    employees,
    cycles: cycles.map((c) => ({
      ...cycleDTO(c),
      appraisals: c._count.appraisals,
      plansApproved: c.goalPlans.filter((p) => p.status === 'APPROVED').length,
      plansAwaiting: c.goalPlans.filter((p) => p.status === 'SUBMITTED').length,
    })),
  })
}

// POST /api/cycles { year, half } — HR creates a cycle; it starts in goal planning.
export async function POST(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const year = Number(body.year)
  const half = Number(body.half)
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    return NextResponse.json({ error: 'Please choose a valid year.' }, { status: 400 })
  if (half !== 1 && half !== 2) return NextResponse.json({ error: 'Please choose H1 or H2.' }, { status: 400 })
  const exists = await db.cycle.findUnique({ where: { year_half: { year, half } } })
  if (exists) return NextResponse.json({ error: `H${half} ${year} already exists.` }, { status: 409 })
  const cycle = await createCycle(year, half)
  await audit(session, 'CYCLE_CREATED', cycle.label, 'goal planning opened')
  await announcePlanning(cycle)
  return NextResponse.json({ cycle: cycleDTO(cycle) })
}

// PATCH /api/cycles { id, action } — HR moves a cycle through its stages:
//   open-appraisal  PLANNING → APPRAISAL  (opening H1 also opens H2 goal planning)
//   close           APPRAISAL → CLOSED     (drafts can no longer be submitted;
//                                           appraisals already in review finish normally)
//   reopen          CLOSED → APPRAISAL     (extension)
// Only one cycle's appraisal can be open at a time.
export async function PATCH(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const cycle = await db.cycle.findUnique({ where: { id: String(body.id ?? '') } })
  if (!cycle) return NextResponse.json({ error: 'Cycle not found.' }, { status: 404 })

  const otherOpen = await db.cycle.findFirst({ where: { status: 'APPRAISAL', id: { not: cycle.id } } })
  const action = String(body.action ?? '')

  if (action === 'open-appraisal' || action === 'reopen') {
    const from = action === 'open-appraisal' ? 'PLANNING' : 'CLOSED'
    if (cycle.status !== from)
      return NextResponse.json({ error: `This cycle is not in the ${from.toLowerCase()} stage.` }, { status: 409 })
    if (otherOpen)
      return NextResponse.json({ error: `Close the ${otherOpen.label.split(' · ')[0]} appraisal first — only one can be open.` }, { status: 409 })
    await db.cycle.update({ where: { id: cycle.id }, data: { status: 'APPRAISAL' } })
    await audit(session, action === 'open-appraisal' ? 'CYCLE_APPRAISAL_OPENED' : 'CYCLE_REOPENED', cycle.label)
    await notify(await everyone(), {
      kind: 'CYCLE',
      title: `${short(cycle.label)} appraisal is open`,
      body: `Complete your 360° self-assessment for ${cycle.label}${cycle.selfAssessmentDeadline ? ` by ${fmt(cycle.selfAssessmentDeadline)}` : ''}.`,
      tab: 'self',
    })
    let opened: string | null = null
    if (cycle.half === 1) {
      const h2 = await db.cycle.findUnique({ where: { year_half: { year: cycle.year, half: 2 } } })
      if (!h2) {
        const created = await createCycle(cycle.year, 2)
        opened = created.label
        await audit(session, 'CYCLE_CREATED', created.label, 'goal planning opened with the H1 appraisal')
        await announcePlanning(created)
      }
    }
    return NextResponse.json({ ok: true, nextPlanningOpened: opened })
  }

  if (action === 'close') {
    if (cycle.status !== 'APPRAISAL')
      return NextResponse.json({ error: 'Only an open appraisal can be closed.' }, { status: 409 })
    await db.cycle.update({ where: { id: cycle.id }, data: { status: 'CLOSED' } })
    await audit(session, 'CYCLE_CLOSED', cycle.label)
    return NextResponse.json({ ok: true })
  }

  // Deadlines (dates as YYYY-MM-DD; empty clears). Stored as end of that day (UTC).
  if (action === 'deadlines') {
    const parse = (v: unknown) => {
      if (v === undefined) return undefined
      if (!v) return null
      const d = new Date(`${String(v)}T23:59:59Z`)
      return Number.isNaN(d.getTime()) ? undefined : d
    }
    const data = {
      planningDeadline: parse(body.planningDeadline),
      selfAssessmentDeadline: parse(body.selfAssessmentDeadline),
      reviewDeadline: parse(body.reviewDeadline),
    }
    await db.cycle.update({ where: { id: cycle.id }, data })
    await audit(
      session,
      'CYCLE_DEADLINES_SET',
      cycle.label,
      `goals ${fmt(data.planningDeadline) ?? '—'} · self-assessment ${fmt(data.selfAssessmentDeadline) ?? '—'} · reviews ${fmt(data.reviewDeadline) ?? '—'}`
    )
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
