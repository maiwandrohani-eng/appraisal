import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'
import { sessionForUser, signToken, verifyPassword } from '@/lib/auth'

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

  const user = await db.user.findUnique({ where: { email } })
  if (!user || !verifyPassword(password, user.passwordHash))
    return NextResponse.json({ error: 'Incorrect email or password. Please try again.' }, { status: 401 })

  const session = await sessionForUser(user.id)
  if (!session)
    return NextResponse.json({ error: 'This account is no longer active. Please contact HR.' }, { status: 403 })

  return NextResponse.json({ token: signToken(user.id), session })
}
