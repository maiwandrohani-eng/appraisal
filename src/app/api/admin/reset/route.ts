import { NextResponse } from 'next/server'
import { reseedAll } from '@/lib/seed'
import { isResponse, requireAdmin } from '@/lib/auth'

// POST /api/admin/reset — wipe all data and reseed the demo organization
// (ADMIN only, from the Settings tab).
export async function POST(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session

  await reseedAll()
  return NextResponse.json({ ok: true })
}
