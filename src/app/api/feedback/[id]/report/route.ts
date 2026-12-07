import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { hrStaffIds, notify } from '@/lib/notify'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

// POST /api/feedback/[id]/report { note } — the recipient reports feedback as
// abusive or inappropriate. HR then sees the whole thread and who sent it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const feedback = await db.feedback.findUnique({ where: { id }, include: { recipient: true } })
  if (!feedback) return NextResponse.json({ error: 'Feedback not found.' }, { status: 404 })
  if (feedback.recipientId !== session.employeeId) return forbidden('Only the person who received it can report it.')
  if (feedback.reportedAt) return NextResponse.json({ error: 'Already reported to HR.' }, { status: 409 })

  const note = String(body.note ?? '').trim().slice(0, 4000) || null
  await db.feedback.update({ where: { id }, data: { reportedAt: new Date(), reportNote: note } })
  await audit(session, 'FEEDBACK_REPORTED', feedback.recipient.fullName, note)
  await notify(await hrStaffIds([feedback.recipientId]), {
    kind: 'HR',
    title: `Feedback reported by ${feedback.recipient.fullName}`,
    body: `${feedback.recipient.fullName} reported feedback they received as inappropriate${note ? `: “${note}”` : ''}. Open Feedback → Copied to me to review it.`,
    tab: 'feedback',
  })
  return NextResponse.json({ ok: true })
}
