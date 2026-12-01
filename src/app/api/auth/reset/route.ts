import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { consumeRateLimit, hashPassword } from '@/lib/auth'

// POST /api/auth/reset { token, password } — set a new password with a reset link.
export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const rate = await consumeRateLimit('password-reset-verify-ip', ip, 30, 60 * 60 * 1000)
  if (!rate.allowed) return NextResponse.json({ error: 'Too many reset attempts. Please wait and try again.' }, { status: 429 })
  const body = await request.json().catch(() => ({}))
  const token = String(body.token ?? '')
  const password = String(body.password ?? '')
  if (password.length < 12) return NextResponse.json({ error: 'Use at least 12 characters.' }, { status: 400 })

  const reset = await db.passwordReset.findUnique({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } })
  if (!reset || reset.usedAt || reset.expiresAt < new Date())
    return NextResponse.json({ error: 'This reset link is invalid or has expired. Please request a new one.' }, { status: 400 })

  const user = await db.user.findUnique({ where: { id: reset.userId }, include: { employee: true } })
  const now = new Date()
  const claimed = await db.$transaction(async (tx) => {
    const use = await tx.passwordReset.updateMany({
      where: { id: reset.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    })
    if (use.count !== 1) return false
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash: hashPassword(password) } })
    // Any other outstanding links for this account stop working too.
    await tx.passwordReset.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: now } })
    await tx.auditLog.create({
      data: { actorName: user?.employee?.fullName ?? user?.email ?? 'User', actorRole: user?.role ?? 'EMPLOYEE', action: 'PASSWORD_RESET_SELF' },
    })
    return true
  })
  if (!claimed) return NextResponse.json({ error: 'This reset link has already been used. Please request a new one.' }, { status: 409 })
  return NextResponse.json({ ok: true })
}
