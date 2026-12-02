import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCeo, getMinTenureDays, setCeo, setSetting } from '@/lib/settings'
import { audit } from '@/lib/audit'
import { DEMO_MODE } from '@/lib/seed'
import { describeWeights, getScoringConfig, setScoringConfig, validateScoring, type ScoringConfig } from '@/lib/scoring-config'
import { isResponse, requireAdmin, requireSession } from '@/lib/auth'

// GET /api/settings — organization settings (any signed-in user).
export async function GET(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  return NextResponse.json({ ceo: await getCeo(), minTenureDays: await getMinTenureDays(), smtpConfigured: !!process.env.SMTP_HOST, demoMode: DEMO_MODE, scoring: await getScoringConfig() })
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
  if (body.scoring !== undefined) {
    const cfg = body.scoring as ScoringConfig
    const error = validateScoring(cfg)
    if (error) return NextResponse.json({ error }, { status: 400 })
    const clean: ScoringConfig = {
      weights: { supervisor: +cfg.weights.supervisor, peer: +cfg.weights.peer, supervisee: +cfg.weights.supervisee, self: +cfg.weights.self },
      raiseBands: cfg.raiseBands.map((b) => ({ minScore: +b.minScore, raise: +b.raise })),
    }
    await setScoringConfig(clean)
    await audit(
      session,
      'SCORING_SETTINGS_CHANGED',
      null,
      `${describeWeights(clean.weights)} · raises: ${clean.raiseBands.map((b) => `≥${b.minScore} → ${b.raise}%`).join(', ')}`
    )
  }
  return NextResponse.json({ ceo: await getCeo(), minTenureDays: await getMinTenureDays(), scoring: await getScoringConfig() })
}
