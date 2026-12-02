import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { canonicalDepartment, getDepartments, validDepartment } from '@/lib/departments'
import { getCurrentCycle } from '@/lib/cycles'
import { audit } from '@/lib/audit'
import { getTopLevelIds, isTopLevel, setTopLevel } from '@/lib/org'
import { ensureSeeded } from '@/lib/seed'
import { employeeDTO } from '@/lib/serialize'
import { forbidden, isResponse, requireHRorAdmin, requireSession } from '@/lib/auth'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// GET /api/employees — the employee directory (any signed-in user).
// Supervisors and first-time activation need the names; appraisal data is
// NOT included here. Each row carries the account status and, for HR/Admin,
// the appraisal status of the current period.
export async function GET(request: Request) {
  await ensureSeeded()
  const session = await requireSession(request)
  if (isResponse(session)) return session

  const privileged = session.role === 'HR' || session.role === 'ADMIN'
  // Staff who have left only appear for HR / admin (directory management).
  const employees = await db.employee.findMany({
    where: privileged ? {} : { active: true },
    include: { supervisor: true, user: true },
    orderBy: { code: 'asc' },
  })
  const cycle = await getCurrentCycle()
  const appraisals = await db.appraisal.findMany({
    where: { period: cycle?.label ?? '__none__' },
    select: { employeeId: true, status: true },
  })
  const statusByEmployee = new Map(appraisals.map((a) => [a.employeeId, a.status]))
  const topLevel = await getTopLevelIds()

  return NextResponse.json({
    employees: employees.map((e) => ({
      ...employeeDTO(e),
      topLevel: topLevel.has(e.id),
      hasAccount: !!e.user,
      appraisalStatus: statusByEmployee.get(e.id) ?? 'NOT_STARTED',
      ...(privileged ? { hireDate: e.hireDate } : {}),
      // Salary is confidential to HR (not even the administrator sees it).
      ...(session.role === 'HR' ? { salary: e.salary } : {}),
    })),
  })
}

// POST /api/employees — add an employee to the directory (HR or Admin).
// The new employee appears in the directory and activates their own account
// by finding their name and setting a password.
export async function POST(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const fullName = String(body.fullName ?? '').trim()
  const email = String(body.email ?? '').trim().toLowerCase()
  const position = String(body.position ?? '').trim()
  const department = canonicalDepartment(String(body.department ?? ''), await getDepartments())
  const phone = String(body.phone ?? '').trim() || null
  const hireDate = body.hireDate ? new Date(body.hireDate) : null
  const supervisorId = body.supervisorId ? String(body.supervisorId) : null
  const isHR = body.isHR === true
  const salary = session.role === 'HR' && body.salary != null && body.salary !== '' ? Number(body.salary) : null
  if (salary != null && (!Number.isFinite(salary) || salary < 0))
    return NextResponse.json({ error: 'Please enter a valid salary.' }, { status: 400 })

  if (fullName.length < 2) return NextResponse.json({ error: 'Please enter the full name.' }, { status: 400 })
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Please enter a valid work email address.' }, { status: 400 })
  if (position.length < 2) return NextResponse.json({ error: 'Please enter the position.' }, { status: 400 })
  if (!validDepartment(department)) return NextResponse.json({ error: 'Please enter the department.' }, { status: 400 })
  // Everyone needs a supervisor except the person HR marks as the top of the
  // organization (e.g. the Board Chair).
  const topLevel = body.topLevel === true
  if (!topLevel) {
    if (!supervisorId) return NextResponse.json({ error: 'Please select the supervisor.' }, { status: 400 })
    const supervisor = await db.employee.findUnique({ where: { id: supervisorId } })
    if (!supervisor || !supervisor.active) return NextResponse.json({ error: 'The selected supervisor was not found.' }, { status: 400 })
    if (supervisorId === body.selfEmployeeId) return NextResponse.json({ error: 'You cannot be your own supervisor.' }, { status: 400 })
  }

  const emailTaken = await db.employee.findUnique({ where: { email } })
  if (emailTaken)
    return NextResponse.json({ error: 'This email address is already registered in the directory.' }, { status: 409 })

  const all = await db.employee.findMany({ select: { code: true } })
  const max = all.reduce((m, e) => {
    const n = parseInt(e.code.replace(/\D/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 0)
  const code = `EMP-${String(max + 1).padStart(3, '0')}`

  const employee = await db.employee.create({
    data: {
      code,
      fullName,
      email,
      position,
      department,
      phone,
      hireDate: hireDate && !Number.isNaN(hireDate.getTime()) ? hireDate : new Date(),
      supervisorId: topLevel ? null : supervisorId,
      isHR,
      salary,
    },
    include: { supervisor: true },
  })
  if (topLevel) await setTopLevel(employee.id, true)
  await audit(session, 'EMPLOYEE_ADDED', `${fullName} (${code})`, `${position}, ${department}${topLevel ? ' · top of organization' : ''}`)
  return NextResponse.json({ employee: { ...employeeDTO(employee), topLevel } })
}

// PATCH /api/employees — update a profile.
//   * The signed-in employee may update their own phone, hire date and
//     supervisor (self-service part of Step 1 of the form).
//   * HR / Admin may update everything, including the HR flag.
export async function PATCH(request: Request) {
  await ensureSeeded()
  const session = await requireSession(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const id = String(body.id ?? '')
  const existing = await db.employee.findUnique({ where: { id }, include: { user: true } })
  if (!existing) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const isSelf = session.employeeId === id
  const isPrivileged = session.role === 'HR' || session.role === 'ADMIN'
  if (!isSelf && !isPrivileged) return forbidden('You can only edit your own profile.')

  // Top of the organization: only HR / admin can set or clear it; such a
  // person has no supervisor. Everyone else must keep a valid supervisor.
  const wasTopLevel = await isTopLevel(id)
  const topLevel = isPrivileged && typeof body.topLevel === 'boolean' ? body.topLevel : wasTopLevel

  let supervisorId = topLevel ? null : existing.supervisorId
  if (!topLevel && body.supervisorId !== undefined) {
    const requested = body.supervisorId ? String(body.supervisorId) : null
    if (!requested) return NextResponse.json({ error: 'Please identify your supervisor.' }, { status: 400 })
    if (requested === id) return NextResponse.json({ error: 'You cannot be your own supervisor.' }, { status: 400 })
    const supervisor = await db.employee.findUnique({ where: { id: requested } })
    if (!supervisor || !supervisor.active) return NextResponse.json({ error: 'The selected supervisor was not found.' }, { status: 400 })
    // Prevent reporting loops (A reports to B, B reports to A).
    let cursor: string | null = supervisor.supervisorId
    for (let i = 0; cursor && i < 50; i++) {
      if (cursor === id)
        return NextResponse.json({ error: `${supervisor.fullName} already reports (directly or indirectly) to this person.` }, { status: 400 })
      cursor = (await db.employee.findUnique({ where: { id: cursor }, select: { supervisorId: true } }))?.supervisorId ?? null
    }
    supervisorId = requested
  }
  if (!topLevel && !supervisorId && wasTopLevel)
    return NextResponse.json({ error: 'Please select the supervisor.' }, { status: 400 })
  if (topLevel !== wasTopLevel) await setTopLevel(id, topLevel)

  if (isSelf && !isPrivileged) {
    const hireDate = body.hireDate ? new Date(body.hireDate) : existing.hireDate
    const employee = await db.employee.update({
      where: { id },
      data: {
        phone: body.phone !== undefined ? String(body.phone ?? '').trim() || null : existing.phone,
        hireDate: hireDate && !Number.isNaN(hireDate.getTime()) ? hireDate : existing.hireDate,
        supervisorId,
      },
      include: { supervisor: true },
    })
    return NextResponse.json({ employee: employeeDTO(employee) })
  }

  // HR / Admin — full edit.
  const fullName = String(body.fullName ?? existing.fullName).trim()
  const email = String(body.email ?? existing.email).trim().toLowerCase()
  const position = String(body.position ?? existing.position).trim()
  const department = canonicalDepartment(String(body.department ?? existing.department), await getDepartments())
  const phone = body.phone !== undefined ? String(body.phone ?? '').trim() || null : existing.phone
  const hireDate = body.hireDate ? new Date(body.hireDate) : existing.hireDate
  const isHR = body.isHR !== undefined ? body.isHR === true : existing.isHR

  if (fullName.length < 2) return NextResponse.json({ error: 'Please enter the full name.' }, { status: 400 })
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Please enter a valid work email address.' }, { status: 400 })
  if (position.length < 2) return NextResponse.json({ error: 'Please enter the position.' }, { status: 400 })
  if (!validDepartment(department)) return NextResponse.json({ error: 'Please enter the department.' }, { status: 400 })

  const emailTaken = await db.employee.findFirst({ where: { email, id: { not: id } } })
  if (emailTaken)
    return NextResponse.json({ error: 'This email address is already registered in the directory.' }, { status: 409 })

  const employee = await db.employee.update({
    where: { id },
    data: {
      fullName,
      email,
      position,
      department,
      phone,
      hireDate: hireDate && !Number.isNaN(hireDate.getTime()) ? hireDate : existing.hireDate,
      supervisorId,
      isHR,
      ...(session.role === 'HR' && body.salary !== undefined
        ? { salary: body.salary === '' || body.salary == null ? null : Math.max(0, Number(body.salary)) || null }
        : {}),
    },
    include: { supervisor: true },
  })
  const changes = [
    existing.fullName !== fullName && `name → ${fullName}`,
    existing.position !== position && `position → ${position}`,
    existing.department !== department && `department → ${department}`,
    existing.supervisorId !== supervisorId && `supervisor → ${employee.supervisor?.fullName ?? '—'}`,
    existing.isHR !== isHR && `HR access → ${isHR ? 'yes' : 'no'}`,
    topLevel !== wasTopLevel && (topLevel ? 'marked as top of organization (no supervisor)' : 'no longer top of organization'),
    (existing.hireDate?.toISOString().slice(0, 10) ?? '') !== (employee.hireDate?.toISOString().slice(0, 10) ?? '') &&
      `hire date → ${employee.hireDate?.toISOString().slice(0, 10) ?? '—'}`,
    session.role === 'HR' && body.salary !== undefined && Number(existing.salary ?? 0) !== Number(body.salary || 0) && 'salary updated',
  ].filter(Boolean)
  if (changes.length) await audit(session, 'EMPLOYEE_EDITED', employee.fullName, changes.join('; '))
  // Keep the login account in sync (email + role) — only when they change:
  // any update to the account ends that person's existing sessions.
  if (existing.user && (existing.user.email !== email || existing.user.role !== (isHR ? 'HR' : 'EMPLOYEE'))) {
    await db.user.update({
      where: { id: existing.user.id },
      data: { email, role: isHR ? 'HR' : 'EMPLOYEE' },
    })
  }
  return NextResponse.json({ employee: employeeDTO(employee) })
}

// DELETE /api/employees?id=… — remove an employee from the directory (HR/Admin).
// Employees with appraisal history cannot be deleted (data integrity).
export async function DELETE(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  const existing = await db.employee.findUnique({
    where: { id },
    include: { _count: { select: { appraisals: true, reviewsGiven: true } } },
  })
  if (!existing) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  if (session.employeeId === id)
    return NextResponse.json({ error: 'You cannot delete your own account.' }, { status: 400 })
  if (existing._count.appraisals > 0 || existing._count.reviewsGiven > 0)
    return NextResponse.json(
      { error: `${existing.fullName} has appraisal records and cannot be deleted. Mark them as having left instead.` },
      { status: 409 }
    )

  await db.employee.delete({ where: { id } })
  await setTopLevel(id, false)
  await audit(session, 'EMPLOYEE_DELETED', `${existing.fullName} (${existing.code})`)
  return NextResponse.json({ ok: true })
}
