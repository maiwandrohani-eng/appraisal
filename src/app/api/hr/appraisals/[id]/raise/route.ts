import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { forbidden, isResponse, requireHR } from '@/lib/auth'
import { getScoringConfig, maxRaise } from '@/lib/scoring-config'

// POST /api/hr/appraisals/[id]/raise { status, percent, note } — HR decides
// the salary raise for a finalized appraisal:
//   APPROVED  the proposed % as is
//   ADJUSTED  a different % (0 to the highest raise band), a note is required
//   DEFERRED  no raise now (e.g. budget or probation), a note is required
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireHR(request)
  if (isResponse(session)) return session
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const a = await db.appraisal.findUnique({ where: { id }, include: { employee: true } })
  if (!a) return NextResponse.json({ error: 'Appraisal not found.' }, { status: 404 })
  if (a.employeeId === session.employeeId) return forbidden('You cannot decide your own raise.')
  if (a.status !== 'COMPLETED' || a.proposedRaise == null)
    return NextResponse.json({ error: 'The appraisal is not finalized yet.' }, { status: 409 })

  const status = String(body.status ?? '')
  const note = String(body.note ?? '').trim() || null
  let percent: number
  if (status === 'APPROVED') percent = a.proposedRaise
  else if (status === 'ADJUSTED') {
    percent = Number(body.percent)
    const cap = maxRaise(await getScoringConfig())
    if (!Number.isFinite(percent) || percent < 0 || percent > cap)
      return NextResponse.json({ error: `The raise must be between 0 and ${cap}%.` }, { status: 400 })
    percent = Math.round(percent * 10) / 10
    if (!note) return NextResponse.json({ error: 'Please explain the adjustment.' }, { status: 400 })
  } else if (status === 'DEFERRED') {
    percent = 0
    if (!note) return NextResponse.json({ error: 'Please explain why the raise is deferred.' }, { status: 400 })
  } else return NextResponse.json({ error: 'Choose approve, adjust or defer.' }, { status: 400 })

  const me = await db.employee.findUnique({ where: { id: session.employeeId as string } })
  await db.appraisal.update({
    where: { id },
    data: { approvedRaise: percent, raiseStatus: status, raiseNote: note, raiseDecidedBy: me?.fullName ?? 'HR', raiseDecidedAt: new Date() },
  })
  await audit(
    session,
    'RAISE_DECIDED',
    a.employee.fullName,
    `${a.period.split(' · ')[0]} · ${status.toLowerCase()} ${percent}% (proposed ${a.proposedRaise}%)${note ? ` · “${note}”` : ''}`
  )
  return NextResponse.json({ ok: true, approvedRaise: percent })
}
