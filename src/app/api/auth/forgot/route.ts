import { createHash, randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { consumeRateLimit } from '@/lib/auth'
import { hrStaffIds, notify, queueEmail } from '@/lib/notify'

const APP_URL = process.env.APP_URL ?? 'http://localhost:3000'
const HOUR = 60 * 60 * 1000

// POST /api/auth/forgot { email } — self-service password reset. Always
// answers the same way so it never reveals whether an email is registered.
// A single-use link valid for 1 hour is emailed. Without an email server,
// HR is notified so they can reset the password for the person.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  const generic = NextResponse.json({
    ok: true,
    message: 'If this email is registered, a reset link has been sent. It is valid for 1 hour.',
  })
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const rate = await consumeRateLimit('password-reset-ip', ip, 10, HOUR)
  if (!rate.allowed) return generic
  if (!email) return generic

  const user = await db.user.findUnique({ where: { email }, include: { employee: true } })
  if (!user || (user.employee && !user.employee.active)) return generic

  // At most 3 reset requests per account per hour.
  const recent = await db.passwordReset.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - HOUR) } } })
  if (recent >= 3) return generic

  const token = randomBytes(32).toString('hex')
  await db.passwordReset.create({
    data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + HOUR) },
  })
  await queueEmail(
    user.email,
    'Reset your INARA appraisal password',
    `Someone (hopefully you) asked to reset your password.\n\nSet a new password here (valid for 1 hour, single use):\n${APP_URL}/?reset=${token}\n\nIf you did not ask for this, ignore this email.`
  )
  if (!process.env.SMTP_HOST && user.employee) {
    await notify(await hrStaffIds([user.employee.id]), {
      kind: 'HR',
      title: `${user.employee.fullName} requested a password reset`,
      body: 'Email is not configured, so the reset link could not be delivered. Reset their password from the Employee Directory if they ask.',
      tab: 'directory',
      email: false,
    })
  }
  return generic
}
