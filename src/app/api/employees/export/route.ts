import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCycle } from '@/lib/cycles'
import { ensureSeeded } from '@/lib/seed'
import { isResponse, requireHRorAdmin } from '@/lib/auth'

// GET /api/employees/export — download the whole employee directory as CSV
// (HR / Admin). Includes account + appraisal status per employee.
function csvCell(value: unknown): string {
  const s = String(value ?? '')
  return `"${s.replace(/"/g, '""')}"`
}

export async function GET(request: Request) {
  await ensureSeeded()
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session

  const cycle = await getCurrentCycle()
  const period = cycle?.label ?? '—'
  const employees = await db.employee.findMany({
    include: { supervisor: true, user: true, appraisals: { where: { period }, select: { status: true } } },
    orderBy: { code: 'asc' },
  })

  const statusLabels: Record<string, string> = {
    NOT_STARTED: 'Not started',
    DRAFT: 'Draft',
    SUBMITTED: 'In 360° review',
    COMPLETED: 'Completed',
  }

  const header = [
    'Employee Code',
    'Full Name',
    'Work Email',
    'Position',
    'Department',
    'Phone',
    'Hire Date',
    'Supervisor',
    'HR Staff',
    'Account Status',
    `Appraisal Status (${period})`,
  ]
  const rows = employees.map((e) => [
    e.code,
    e.fullName,
    e.email,
    e.position,
    e.department,
    e.phone ?? '',
    e.hireDate ? new Date(e.hireDate).toISOString().slice(0, 10) : '',
    e.supervisor?.fullName ?? '',
    e.isHR ? 'Yes' : 'No',
    e.user ? 'Activated' : 'Not activated',
    statusLabels[e.appraisals[0]?.status ?? 'NOT_STARTED'] ?? 'Not started',
  ])

  const csv = '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')
  const date = new Date().toISOString().slice(0, 10)

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="inara-employee-directory-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
