import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { DEV_STATUSES, isSafeUrl } from '@/lib/development'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

// POST /api/development/progress { assignmentId, status, note?, evidenceUrl? }
// — the employee updates their own progress on an assignment.
export async function POST(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const a = await db.developmentAssignment.findUnique({ where: { id: String(body.assignmentId ?? '') }, include: { item: true } })
  if (!a) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  if (a.employeeId !== session.employeeId) return forbidden('You can only update your own development.')
  if (a.item.status !== 'ACTIVE') return NextResponse.json({ error: 'This item was archived.' }, { status: 409 })

  const status = String(body.status ?? a.status)
  if (!(DEV_STATUSES as readonly string[]).includes(status)) return NextResponse.json({ error: 'Unknown status.' }, { status: 400 })
  const evidenceUrl = body.evidenceUrl === undefined ? a.evidenceUrl : String(body.evidenceUrl ?? '').trim() || null
  if (evidenceUrl && !isSafeUrl(evidenceUrl))
    return NextResponse.json({ error: 'The evidence link must start with http:// or https://' }, { status: 400 })
  const note = body.note === undefined ? a.employeeNote : String(body.note ?? '').trim().slice(0, 2000) || null

  const now = new Date()
  await db.developmentAssignment.update({
    where: { id: a.id },
    data: {
      status,
      employeeNote: note,
      evidenceUrl,
      startedAt: status !== 'NOT_STARTED' ? (a.startedAt ?? now) : null,
      completedAt: status === 'COMPLETED' ? (a.completedAt ?? now) : null,
    },
  })
  return NextResponse.json({ ok: true })
}
