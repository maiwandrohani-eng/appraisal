import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isResponse, requireHRorAdmin } from '@/lib/auth'

// GET /api/audit?q=&action=&take= — the audit log (HR and administrators).
export async function GET(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get('q') ?? '').trim()
  const action = (searchParams.get('action') ?? '').trim()
  const take = Math.min(500, Math.max(1, Number(searchParams.get('take') ?? 200) || 200))

  const entries = await db.auditLog.findMany({
    where: {
      ...(action ? { action } : {}),
      ...(q ? { OR: [{ actorName: { contains: q, mode: 'insensitive' as const } }, { target: { contains: q, mode: 'insensitive' as const } }, { details: { contains: q, mode: 'insensitive' as const } }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take,
  })
  const actions = (await db.auditLog.findMany({ distinct: ['action'], select: { action: true } })).map((a) => a.action).sort()
  return NextResponse.json({ entries, actions })
}
