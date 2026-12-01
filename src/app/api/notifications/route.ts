import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { maybeAutoBackup } from '@/lib/backup'
import { runReminders } from '@/lib/reminders'
import { isResponse, requireSession } from '@/lib/auth'

// GET /api/notifications — my latest notifications and unread count. Polled
// by the app, so it also runs housekeeping: reminders (at most every 6 hours)
// and the daily database backup.
export async function GET(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  await runReminders().catch(() => undefined)
  await maybeAutoBackup()

  if (!session.employeeId) return NextResponse.json({ notifications: [], unread: 0 })
  const [notifications, unread] = await Promise.all([
    db.notification.findMany({ where: { employeeId: session.employeeId }, orderBy: { createdAt: 'desc' }, take: 40 }),
    db.notification.count({ where: { employeeId: session.employeeId, readAt: null } }),
  ])
  return NextResponse.json({
    unread,
    notifications: notifications.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      tab: n.tab,
      read: !!n.readAt,
      createdAt: n.createdAt,
    })),
  })
}

// POST /api/notifications { ids } | { all: true } — mark as read.
export async function POST(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  if (!session.employeeId) return NextResponse.json({ ok: true })
  const body = await request.json().catch(() => ({}))
  const where = body.all
    ? { employeeId: session.employeeId, readAt: null }
    : { employeeId: session.employeeId, id: { in: (Array.isArray(body.ids) ? body.ids : []).map(String) } }
  await db.notification.updateMany({ where, data: { readAt: new Date() } })
  return NextResponse.json({ ok: true })
}
