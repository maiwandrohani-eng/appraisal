import { NextResponse } from 'next/server'
import { isTopLevel } from '@/lib/org'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'
import { hashPassword, sessionForUser, setSessionCookie, signToken } from '@/lib/auth'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// POST /api/auth/activate — first-time sign-in for an employee who is in the
// HR directory but has no account yet. The employee searches their name,
// picks themselves, sets a password (and completes supervisor/phone if HR
// left them open), and continues straight into their appraisal.
export async function POST(request: Request) {
  await ensureSeeded()
  const body = await request.json().catch(() => ({}))
  const employeeId = String(body.employeeId ?? '')
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const supervisorId = body.supervisorId ? String(body.supervisorId) : null
  const phone = String(body.phone ?? '').trim() || null

  if (!employeeId) return NextResponse.json({ error: 'Please select your name in the directory first.' }, { status: 400 })
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Please enter a valid work email address.' }, { status: 400 })
  if (password.length < 12) return NextResponse.json({ error: 'Please choose a password of at least 12 characters.' }, { status: 400 })

  const employee = await db.employee.findUnique({ where: { id: employeeId }, include: { user: true } })
  if (!employee) return NextResponse.json({ error: 'This directory record no longer exists.' }, { status: 404 })
  if (employee.user)
    return NextResponse.json(
      { error: 'This employee already has an account — please sign in instead, or ask HR to reset your password.' },
      { status: 409 }
    )

  // The work email becomes the sign-in email; keep the directory record in sync.
  const emailClashUser = await db.user.findUnique({ where: { email } })
  if (emailClashUser) return NextResponse.json({ error: 'That email address already has an account.' }, { status: 409 })
  const emailClashEmployee = await db.employee.findFirst({ where: { email, id: { not: employeeId } } })
  if (emailClashEmployee)
    return NextResponse.json({ error: 'That email address is already used by another employee in the directory.' }, { status: 409 })

  // The top of the organization (marked by HR) has no supervisor.
  const topLevel = await isTopLevel(employeeId)
  let finalSupervisorId = topLevel ? null : employee.supervisorId
  if (supervisorId && !topLevel) {
    if (supervisorId === employeeId)
      return NextResponse.json({ error: 'You cannot be your own supervisor.' }, { status: 400 })
    const supervisor = await db.employee.findUnique({ where: { id: supervisorId } })
    if (!supervisor) return NextResponse.json({ error: 'The selected supervisor was not found.' }, { status: 400 })
    finalSupervisorId = supervisorId
  }
  if (!finalSupervisorId && !topLevel)
    return NextResponse.json({ error: 'Please identify your supervisor to finish your profile.' }, { status: 400 })

  await db.employee.update({
    where: { id: employeeId },
    data: { email, phone, supervisorId: finalSupervisorId },
  })

  const user = await db.user.create({
    data: {
      email,
      passwordHash: hashPassword(password),
      role: employee.isHR ? 'HR' : 'EMPLOYEE',
      employeeId,
    },
  })

  const session = await sessionForUser(user.id)
  return setSessionCookie(NextResponse.json({ session }), signToken(user.id))
}
