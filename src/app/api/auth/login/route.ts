import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'
import { consumeRateLimit, sessionForUser, setSessionCookie, signToken, verifyPassword } from '@/lib/auth'

// POST /api/auth/login — sign in with work email + password.
// Roles: EMPLOYEE (appraisal tabs) · HR (dashboard, directory, every final
// appraisal form) · ADMIN (directory + settings).
export async function POST(request: Request) {
  await ensureSeeded()
  const body = await request.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')

  if (!email || !password)
    return NextResponse.json({ error: 'Please enter your work email and password.' }, { status: 400 })

  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const [byIp, byEmail] = await Promise.all([
    consumeRateLimit('login-ip', forwardedFor, 20, 15 * 60 * 1000),
    consumeRateLimit('login-email', email, 10, 15 * 60 * 1000),
  ])
  if (!byIp.allowed || !byEmail.allowed) {
    const retry = Math.max(byIp.retryAfterSeconds, byEmail.retryAfterSeconds)
    return NextResponse.json({ error: 'Too many sign-in attempts. Please wait and try again.' }, { status: 429, headers: { 'Retry-After': String(retry) } })
  }

  const user = await db.user.findUnique({ where: { email } })
  if (!user || !verifyPassword(password, user.passwordHash))
    return NextResponse.json({ error: 'Incorrect email or password. Please try again.' }, { status: 401 })

  const session = await sessionForUser(user.id)
  if (!session)
    return NextResponse.json({ error: 'This account is no longer active. Please contact HR.' }, { status: 403 })

  return setSessionCookie(NextResponse.json({ session }), signToken(user.id))
}
