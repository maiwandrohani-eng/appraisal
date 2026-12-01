import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { hashPassword } from '@/lib/auth'

// POST /api/auth/reset { token, password } — set a new password with a reset link.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const token = String(body.token ?? '')
  const password = String(body.password ?? '')
  if (password.length < 6) return NextResponse.json({ error: 'Use at least 6 characters.' }, { status: 400 })

  const reset = await db.passwordReset.findUnique({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } })
  if (!reset || reset.usedAt || reset.expiresAt < new Date())
    return NextResponse.json({ error: 'This reset link is invalid or has expired. Please request a new one.' }, { status: 400 })

  await db.user.update({ where: { id: reset.userId }, data: { passwordHash: hashPassword(password) } })
  await db.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } })
  // Any other outstanding links for this account stop working too.
  await db.passwordReset.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: new Date() } })
  const user = await db.user.findUnique({ where: { id: reset.userId }, include: { employee: true } })
  await db.auditLog.create({
    data: { actorName: user?.employee?.fullName ?? user?.email ?? 'User', actorRole: user?.role ?? 'EMPLOYEE', action: 'PASSWORD_RESET_SELF' },
  })
  return NextResponse.json({ ok: true })
}
