import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { notifyFeedback, resolveCopies, validateBody } from '@/lib/feedback'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

// POST /api/feedback/[id] { body, copySupervisor, copyHR, copyCEO } — reply in
// a feedback thread. Only the (anonymous) sender and the recipient can reply;
// each reply chooses its own copies. The sender stays anonymous.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const feedback = await db.feedback.findUnique({ where: { id } })
  if (!feedback) return NextResponse.json({ error: 'Feedback not found.' }, { status: 404 })
  const author = feedback.senderId === meId ? 'SENDER' : feedback.recipientId === meId ? 'RECIPIENT' : null
  if (!author) return forbidden('Only the people in this conversation can reply.')

  const text = validateBody(body.body)
  if (!text.ok) return NextResponse.json({ error: text.error }, { status: 400 })
  const copies = await resolveCopies(feedback.recipientId, meId, body)

  await db.feedbackMessage.create({ data: { feedbackId: id, author, body: text.body, ...copies } })
  await db.feedback.update({ where: { id }, data: { updatedAt: new Date() } })
  await db.feedbackView.upsert({
    where: { feedbackId_employeeId: { feedbackId: id, employeeId: meId } },
    create: { feedbackId: id, employeeId: meId, lastReadAt: new Date() },
    update: { lastReadAt: new Date() },
  })
  const recipient = await db.employee.findUnique({ where: { id: feedback.recipientId }, select: { fullName: true } })
  await notifyFeedback({
    recipientId: feedback.recipientId,
    authorId: meId,
    toId: author === 'SENDER' ? feedback.recipientId : feedback.senderId,
    copies,
    isNew: false,
    recipientName: recipient?.fullName ?? '',
  })
  return NextResponse.json({ ok: true })
}
