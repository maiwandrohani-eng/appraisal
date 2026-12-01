import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'
import { hashPassword, isResponse, requireHRorAdmin } from '@/lib/auth'
import { audit } from '@/lib/audit'

// POST /api/employees/reset-password — HR/Admin resets an employee's password
// to a unique random temporary password. The value is shown to HR once.
export async function POST(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const employeeId = String(body.employeeId ?? '')
  const employee = await db.employee.findUnique({ where: { id: employeeId }, include: { user: true } })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })
  if (!employee.user)
    return NextResponse.json({ error: 'This employee has not activated an account yet.' }, { status: 409 })

  const temporaryPassword = randomBytes(24).toString('base64url')
  await db.user.update({
    where: { id: employee.user.id },
    data: { passwordHash: hashPassword(temporaryPassword) },
  })
  await audit(session, 'PASSWORD_RESET_BY_HR', employee.fullName)
  return NextResponse.json({ ok: true, email: employee.user.email, temporaryPassword })
}
