import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { DEPARTMENTS } from '@/lib/constants'
import { ensureSeeded } from '@/lib/seed'
import { isResponse, requireHRorAdmin } from '@/lib/auth'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// POST /api/employees/import — bulk-add employees to the directory (HR/Admin).
// Body: { rows: [{ fullName, email, position, department, phone?, hireDate?, supervisorEmail? }] }
// Existing emails are skipped (never duplicated); supervisors are resolved by
// email when present. New employees activate their own accounts by finding
// their name on the sign-in screen.
export async function POST(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const body = await request.json().catch(() => ({}))
  const rows = Array.isArray(body.rows) ? body.rows : []
  if (rows.length === 0) return NextResponse.json({ error: 'No rows found — check the CSV format.' }, { status: 400 })
  if (rows.length > 500) return NextResponse.json({ error: 'Please import up to 500 employees at a time.' }, { status: 400 })

  const existingEmployees = await db.employee.findMany({ select: { id: true, email: true, code: true } })
  const knownEmails = new Map(existingEmployees.map((e) => [e.email, e]))
  let maxCode = existingEmployees.reduce((m, e) => {
    const n = parseInt(e.code.replace(/\D/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 0)

  const skipped: { email: string; reason: string }[] = []
  const warnings: string[] = []
  let added = 0

  for (const [index, raw] of rows.entries()) {
    const fullName = String(raw?.fullName ?? raw?.name ?? '').trim()
    const email = String(raw?.email ?? '').trim().toLowerCase()
    const position = String(raw?.position ?? raw?.title ?? '').trim()
    const department = String(raw?.department ?? '').trim()
    const phone = String(raw?.phone ?? '').trim() || null
    const supervisorEmail = String(raw?.supervisorEmail ?? raw?.supervisor ?? '').trim().toLowerCase()

    if (fullName.length < 2 || !EMAIL_RE.test(email) || position.length < 2 || !department) {
      skipped.push({ email: email || `(row ${index + 1})`, reason: 'Missing name, email, position or department' })
      continue
    }
    if (!DEPARTMENTS.includes(department as (typeof DEPARTMENTS)[number])) {
      skipped.push({ email, reason: `Unknown department "${department}"` })
      continue
    }
    if (knownEmails.has(email)) {
      skipped.push({ email, reason: 'Already in the directory' })
      continue
    }

    let supervisorId: string | null = null
    if (supervisorEmail) {
      const supervisor = knownEmails.get(supervisorEmail)
      if (supervisor) supervisorId = supervisor.id
      else warnings.push(`Row ${index + 1} (${fullName}): supervisor "${supervisorEmail}" not found yet — assign one in the directory.`)
    }

    maxCode += 1
    const created = await db.employee.create({
      data: {
        code: `EMP-${String(maxCode).padStart(3, '0')}`,
        fullName,
        email,
        position,
        department,
        phone,
        hireDate: raw?.hireDate ? new Date(raw.hireDate) : null,
        supervisorId,
      },
      select: { id: true, email: true },
    })
    knownEmails.set(created.email, { id: created.id, email: created.email, code: `EMP-${maxCode}` })
    added += 1
  }

  return NextResponse.json({ added, skipped, warnings })
}
