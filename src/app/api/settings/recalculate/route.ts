import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import type { Ratings } from '@/lib/constants'
import { getCurrentCycle } from '@/lib/cycles'
import { computeFinalResult } from '@/lib/scoring'
import { getScoringConfig } from '@/lib/scoring-config'
import { audit } from '@/lib/audit'
import { isResponse, requireAdmin } from '@/lib/auth'

// POST /api/settings/recalculate — apply the current scoring settings to the
// current period's completed appraisals whose raise HR has not decided yet.
// Decided raises are never changed.
export async function POST(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const cycle = await getCurrentCycle()
  if (!cycle) return NextResponse.json({ updated: 0 })
  const config = await getScoringConfig()
  const appraisals = await db.appraisal.findMany({
    where: { period: cycle.label, status: 'COMPLETED', raiseStatus: null },
    include: { reviews: { include: { reviewer: true } } },
  })
  let updated = 0
  for (const a of appraisals) {
    const result = computeFinalResult(
      JSON.parse(a.selfRatings || '{}') as Ratings,
      a.reviews
        .filter((r) => r.status === 'COMPLETED')
        .map((r) => ({ relationship: r.relationship, reviewerName: r.reviewer.fullName, ratings: JSON.parse(r.ratings || '{}') as Ratings })),
      config
    )
    if (result.finalScore !== a.finalScore || result.proposedRaise !== a.proposedRaise) {
      await db.appraisal.update({ where: { id: a.id }, data: { finalScore: result.finalScore, proposedRaise: result.proposedRaise } })
      updated++
    }
  }
  await audit(session, 'SCORES_RECALCULATED', cycle.label.split(' · ')[0], `${updated} of ${appraisals.length} undecided appraisal(s) changed`)
  return NextResponse.json({ updated, checked: appraisals.length })
}
