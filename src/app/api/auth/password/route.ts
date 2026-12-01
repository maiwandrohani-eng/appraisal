import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { hashPassword, isResponse, requireSession, setSessionCookie, signToken, verifyPassword } from '@/lib/auth'

// POST /api/auth/password — change my own password (current password required).
export async function POST(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const currentPassword = String(body.currentPassword ?? '')
  const newPassword = String(body.newPassword ?? '')

  if (newPassword.length < 12)
    return NextResponse.json({ error: 'The new password must be at least 12 characters.' }, { status: 400 })

  const user = await db.user.findUnique({ where: { id: session.userId } })
  if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  if (!verifyPassword(currentPassword, user.passwordHash))
    return NextResponse.json({ error: 'Your current password is incorrect.' }, { status: 400 })

  await db.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(newPassword) } })
  return setSessionCookie(NextResponse.json({ ok: true }), signToken(user.id))
}
