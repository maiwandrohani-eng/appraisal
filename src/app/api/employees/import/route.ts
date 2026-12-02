import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureSeeded } from '@/lib/seed'
import { audit } from '@/lib/audit'
import { getDepartments } from '@/lib/departments'
import { getTopLevelIds } from '@/lib/org'
import { planImport, rowsFromCsv, type ImportRow } from '@/lib/directory-import'
import { isResponse, requireHRorAdmin } from '@/lib/auth'

export const maxDuration = 120

// POST /api/employees/import — bulk-add or update employees (HR/Admin).
// Body: { csv, updateExisting?: boolean, dryRun?: boolean }
// Accepts the same CSV the export produces (extra columns are ignored) or the
// shorter template. The supervisor may be a name or an email, in any row order.
// With dryRun the plan is returned without saving anything.
export async function POST(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const parsed = typeof body.csv === 'string' ? rowsFromCsv(body.csv) : { rows: legacyRows(body.rows) }
  if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const rows = parsed.rows
  if (rows.length === 0) return NextResponse.json({ error: 'No employee rows found in the file.' }, { status: 400 })
  if (rows.length > 1000) return NextResponse.json({ error: 'Please import up to 1,000 employees at a time.' }, { status: 400 })

  const existing = await db.employee.findMany({
    select: { id: true, fullName: true, email: true, position: true, department: true, phone: true, hireDate: true, supervisorId: true, isHR: true, active: true, code: true },
  })
  const plan = planImport(rows, existing, {
    updateExisting: body.updateExisting !== false,
    departments: await getDepartments(),
    topLevelIds: await getTopLevelIds(),
  })
  const summary = {
    rows: rows.length,
    added: plan.creates.length,
    updated: plan.updates.length,
    unchanged: plan.unchanged,
    skipped: plan.skipped,
    warnings: plan.warnings,
    notes: plan.notes,
    newDepartments: plan.newDepartments,
    updates: plan.updates.map((u) => ({ line: u.line, name: u.fullName, changes: u.changes })),
  }
  if (body.dryRun === true) return NextResponse.json({ dryRun: true, ...summary })

  // ---- apply -------------------------------------------------------------
  let maxCode = existing.reduce((m, e) => {
    const n = parseInt(e.code.replace(/\D/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 0)
  const keyToId = new Map<string, string>(existing.map((e) => [e.id, e.id]))
  if (plan.creates.length > 0) {
    const created = await db.employee.createManyAndReturn({
      data: plan.creates.map((c) => ({
        code: `EMP-${String(++maxCode).padStart(3, '0')}`,
        fullName: c.fullName,
        email: c.email,
        position: c.position,
        department: c.department,
        phone: c.phone,
        hireDate: c.hireDate,
        isHR: c.isHR,
      })),
      select: { id: true, email: true },
    })
    for (const c of created) keyToId.set(c.email, c.id)
  }
  for (const u of plan.updates) if (Object.keys(u.data).length > 0) await db.employee.update({ where: { id: u.id }, data: u.data })

  // supervisor links, grouped by supervisor (one query per supervisor)
  const bySupervisor = new Map<string, string[]>()
  for (const l of plan.links) {
    const person = keyToId.get(l.person), supervisor = keyToId.get(l.supervisor)
    if (person && supervisor) bySupervisor.set(supervisor, [...(bySupervisor.get(supervisor) ?? []), person])
  }
  for (const [supervisorId, ids] of bySupervisor) await db.employee.updateMany({ where: { id: { in: ids } }, data: { supervisorId } })

  // keep activated accounts' role in line with HR access (only when it changes)
  for (const u of plan.updates.filter((x) => x.data.isHR !== undefined)) {
    const user = await db.user.findUnique({ where: { employeeId: u.id } })
    const role = u.data.isHR ? 'HR' : 'EMPLOYEE'
    if (user && user.role !== 'ADMIN' && user.role !== role) await db.user.update({ where: { id: user.id }, data: { role } })
  }

  await audit(
    session,
    'DIRECTORY_IMPORTED',
    `${rows.length} rows`,
    `${plan.creates.length} added · ${plan.updates.length} updated · ${plan.skipped.length} skipped${plan.newDepartments.length ? ` · new departments: ${plan.newDepartments.join(', ')}` : ''}`
  )
  return NextResponse.json({ dryRun: false, ...summary })
}

// Older clients sent parsed rows with supervisorEmail.
function legacyRows(raw: unknown): ImportRow[] {
  if (!Array.isArray(raw)) return []
  return raw.map((r: Record<string, unknown>, i) => ({
    line: i + 2,
    fullName: String(r?.fullName ?? r?.name ?? '').trim(),
    email: String(r?.email ?? '').trim().toLowerCase(),
    position: String(r?.position ?? r?.title ?? '').trim(),
    department: String(r?.department ?? '').trim(),
    phone: String(r?.phone ?? '').trim(),
    hireDate: String(r?.hireDate ?? '').trim(),
    supervisor: String(r?.supervisorEmail ?? r?.supervisor ?? '').trim(),
    isHR: typeof r?.isHR === 'boolean' ? r.isHR : undefined,
  }))
}
