import { NextResponse } from 'next/server'
import { DEMO_MODE, reseedAll } from '@/lib/seed'
import { isResponse, requireAdmin } from '@/lib/auth'

// POST /api/admin/reset — wipe all data and reseed the demo organization
// (ADMIN only, from the Settings tab).
export async function POST(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session

  if (!DEMO_MODE)
    return NextResponse.json({ error: 'Resetting is only available in demo mode — it would delete all real data.' }, { status: 403 })
  await reseedAll()
  return NextResponse.json({ ok: true })
}
