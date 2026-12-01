import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { resolveCopies, validateBody } from '@/lib/feedback'
import { getCeo } from '@/lib/settings'
import { isResponse, requireEmployee } from '@/lib/auth'
import { notifyFeedback } from '@/lib/feedback'

type Msg = {
  id: string
  author: string
  body: string
  copySupervisor: boolean
  copyHR: boolean
  copyCEO: boolean
  copiedSupervisorId: string | null
  copiedCeoId: string | null
  createdAt: Date
}

// GET /api/feedback — my anonymous-feedback threads:
//   received — feedback about me; the sender is NEVER included
//   sent     — feedback I wrote (I know who I wrote to)
//   copied   — threads where I was copied as the recipient's supervisor, as
//              HR or as CEO; only the messages I was copied on. The sender is
//              revealed only to HR staff on threads where HR was copied.
// Anonymity is enforced here: sender details never leave the server otherwise.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const me = await db.employee.findUnique({ where: { id: meId } })
  if (!me) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const ceo = await getCeo()
  const names = new Map<string, string>()
  const nameOf = async (id: string | null) => {
    if (!id) return null
    if (!names.has(id)) {
      const e = await db.employee.findUnique({ where: { id }, select: { fullName: true } })
      names.set(id, e?.fullName ?? '—')
    }
    return names.get(id)!
  }
  const messageDTO = async (m: Msg) => ({
    id: m.id,
    author: m.author as 'SENDER' | 'RECIPIENT',
    body: m.body,
    copies: {
      supervisor: m.copySupervisor ? await nameOf(m.copiedSupervisorId) : null,
      hr: m.copyHR,
      ceo: m.copyCEO ? await nameOf(m.copiedCeoId) : null,
    },
    createdAt: m.createdAt,
  })
  const person = (e: { id: string; fullName: string; position: string; department: string }) => ({
    id: e.id,
    fullName: e.fullName,
    position: e.position,
    department: e.department,
  })
  const order = { messages: { orderBy: { createdAt: 'asc' as const } } }

  const received = await db.feedback.findMany({
    where: { recipientId: meId },
    include: order,
    orderBy: { updatedAt: 'desc' },
  })
  const sent = await db.feedback.findMany({
    where: { senderId: meId },
    include: { ...order, recipient: true },
    orderBy: { updatedAt: 'desc' },
  })
  const views = new Map(
    (await db.feedbackView.findMany({ where: { employeeId: meId } })).map((v) => [v.feedbackId, v.lastReadAt.getTime()])
  )
  // Unread = a message I can see, written by someone else, newer than my last visit.
  const isUnread = (threadId: string, msgs: { createdAt: Date; author: string }[], myRole: string | null) => {
    const seen = views.get(threadId) ?? 0
    return msgs.some((m) => m.author !== myRole && m.createdAt.getTime() > seen)
  }
  // HR also sees threads the recipient reported as abusive (whole thread + sender).
  const copiedOn = (m: Msg, reported: boolean) =>
    m.copiedSupervisorId === meId || m.copiedCeoId === meId || (me.isHR && (m.copyHR || reported))
  const copiedCandidates = await db.feedback.findMany({
    where: {
      senderId: { not: meId },
      recipientId: { not: meId },
      OR: [
        {
          messages: {
            some: { OR: [{ copiedSupervisorId: meId }, { copiedCeoId: meId }, ...(me.isHR ? [{ copyHR: true }] : [])] },
          },
        },
        ...(me.isHR ? [{ reportedAt: { not: null } }] : []),
      ],
    },
    include: { ...order, recipient: true, sender: true },
    orderBy: { updatedAt: 'desc' },
  })

  return NextResponse.json({
    me: { isHR: me.isHR },
    ceo: ceo ? { id: ceo.id, fullName: ceo.fullName } : null,
    received: await Promise.all(
      received.map(async (f) => ({
        id: f.id,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
        unread: isUnread(f.id, f.messages, 'RECIPIENT'),
        reportedAt: f.reportedAt,
        messages: await Promise.all(f.messages.map(messageDTO)),
      }))
    ),
    sent: await Promise.all(
      sent.map(async (f) => ({
        id: f.id,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
        unread: isUnread(f.id, f.messages, 'SENDER'),
        recipient: person(f.recipient),
        recipientSupervisorId: f.recipient.supervisorId,
        messages: await Promise.all(f.messages.map(messageDTO)),
      }))
    ),
    copied: await Promise.all(
      copiedCandidates.map(async (f) => {
        const reported = !!f.reportedAt
        const mine = f.messages.filter((m) => copiedOn(m, reported))
        const as = new Set<string>()
        for (const m of mine) {
          if (m.copiedSupervisorId === meId) as.add('SUPERVISOR')
          if (m.copiedCeoId === meId) as.add('CEO')
          if (m.copyHR && me.isHR) as.add('HR')
        }
        if (reported && me.isHR) as.add('REPORTED')
        const hrCanSeeSender = me.isHR && (reported || f.messages.some((m) => m.copyHR))
        return {
          id: f.id,
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
          recipient: person(f.recipient),
          copiedAs: [...as],
          unread: isUnread(f.id, mine, null),
          reportedAt: f.reportedAt,
          reportNote: me.isHR ? f.reportNote : null,
          sender: hrCanSeeSender ? person(f.sender) : null,
          messages: await Promise.all(mine.map(messageDTO)),
        }
      })
    ),
  })
}

// POST /api/feedback { recipientId, body, copySupervisor, copyHR, copyCEO } —
// give anonymous feedback to anyone in the organization.
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const body = await request.json().catch(() => ({}))

  const recipientId = String(body.recipientId ?? '')
  if (!recipientId) return NextResponse.json({ error: 'Please choose who the feedback is for.' }, { status: 400 })
  if (recipientId === meId) return NextResponse.json({ error: 'You cannot give feedback to yourself.' }, { status: 400 })
  const recipient = await db.employee.findUnique({ where: { id: recipientId } })
  if (!recipient) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const text = validateBody(body.body)
  if (!text.ok) return NextResponse.json({ error: text.error }, { status: 400 })
  const copies = await resolveCopies(recipientId, meId, body)

  const feedback = await db.feedback.create({
    data: {
      senderId: meId,
      recipientId,
      messages: { create: { author: 'SENDER', body: text.body, ...copies } },
      views: { create: { employeeId: meId, lastReadAt: new Date() } },
    },
  })
  await notifyFeedback({ recipientId, authorId: meId, toId: recipientId, copies, isNew: true, recipientName: recipient.fullName })
  return NextResponse.json({ ok: true, id: feedback.id })
}
