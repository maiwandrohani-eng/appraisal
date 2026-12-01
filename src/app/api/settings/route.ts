import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCeo, getMinTenureDays, setCeo, setSetting } from '@/lib/settings'
import { audit } from '@/lib/audit'
import { DEMO_MODE } from '@/lib/seed'
import { isResponse, requireAdmin, requireSession } from '@/lib/auth'

// GET /api/settings — organization settings (any signed-in user).
export async function GET(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  return NextResponse.json({ ceo: await getCeo(), minTenureDays: await getMinTenureDays(), smtpConfigured: !!process.env.SMTP_HOST, demoMode: DEMO_MODE })
}

// PUT /api/settings { ceoEmployeeId } — the administrator chooses the CEO
// (used for "copy the CEO" on anonymous feedback).
export async function PUT(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  if (body.ceoEmployeeId !== undefined) {
    const id = body.ceoEmployeeId ? String(body.ceoEmployeeId) : null
    const employee = id ? await db.employee.findUnique({ where: { id } }) : null
    if (id && !employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })
    await setCeo(id)
    await audit(session, 'CEO_SET', employee?.fullName ?? '—')
  }
  if (body.minTenureDays !== undefined) {
    const days = Number(body.minTenureDays)
    if (!Number.isInteger(days) || days < 0 || days > 180)
      return NextResponse.json({ error: 'Use a whole number of days between 0 and 180.' }, { status: 400 })
    await setSetting('minTenureDays', String(days))
    await audit(session, 'ELIGIBILITY_SET', null, `new hires need ${days} days in a period`)
  }
  return NextResponse.json({ ceo: await getCeo(), minTenureDays: await getMinTenureDays() })
}
