import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isResponse, requireEmployee } from '@/lib/auth'

// POST /api/feedback/read { ids } — mark feedback threads as read by me.
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const meId = session.employeeId as string
  const body = await request.json().catch(() => ({}))
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 500)
  const now = new Date()
  for (const feedbackId of ids) {
    if (!(await db.feedback.findUnique({ where: { id: feedbackId }, select: { id: true } }))) continue
    await db.feedbackView.upsert({
      where: { feedbackId_employeeId: { feedbackId, employeeId: meId } },
      create: { feedbackId, employeeId: meId, lastReadAt: now },
      update: { lastReadAt: now },
    })
  }
  return NextResponse.json({ ok: true })
}
