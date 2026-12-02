import { averageRatings, type Ratings } from '@/lib/constants'
import { DEFAULT_SCORING, raiseForScore, type ScoringConfig } from '@/lib/scoring-config'

export type ScoreComponent = {
  relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE' | 'SELF'
  reviewerName?: string
  score: number
  weight: number // re-normalized percentage (0-100)
}

export type FinalResult = {
  finalScore: number
  proposedRaise: number
  components: ScoreComponent[]
  missing: ('PEER' | 'SUPERVISEE')[]
}

// Compute the weighted final score from the self-assessment and the completed
// 360° reviews. Missing components are excluded and the remaining weights are
// re-normalized proportionally — nothing is fabricated as zero.
export function computeFinalResult(
  selfRatings: Ratings,
  reviews: { relationship: string; reviewerName: string; ratings: Ratings }[],
  config: ScoringConfig = DEFAULT_SCORING
): FinalResult {
  const WEIGHTS = config.weights
  const byRelationship = new Map(reviews.map((r) => [r.relationship, r]))

  const candidates: { key: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE' | 'SELF'; weight: number }[] = [
    { key: 'SUPERVISOR', weight: WEIGHTS.supervisor },
    { key: 'PEER', weight: WEIGHTS.peer },
    { key: 'SUPERVISEE', weight: WEIGHTS.supervisee },
    { key: 'SELF', weight: WEIGHTS.self },
  ]
  const available = candidates.filter((c) => {
    if (c.key === 'SELF') return averageRatings(selfRatings) !== null
    const review = byRelationship.get(c.key)
    return review ? averageRatings(review.ratings) !== null : false
  })

  const totalWeight = available.reduce((sum, c) => sum + c.weight, 0)
  const components: ScoreComponent[] = []
  let finalScore = 0

  for (const c of available) {
    let score: number | null = null
    let reviewerName: string | undefined
    if (c.key === 'SELF') {
      score = averageRatings(selfRatings)
    } else {
      const review = byRelationship.get(c.key)!
      score = averageRatings(review.ratings)
      reviewerName = review.reviewerName
    }
    if (score === null) continue
    const normalizedWeight = (c.weight / totalWeight) * 100
    finalScore += score * (normalizedWeight / 100)
    components.push({ relationship: c.key, reviewerName, score: Math.round(score * 100) / 100, weight: Math.round(normalizedWeight * 10) / 10 })
  }

  finalScore = Math.round(finalScore * 100) / 100
  const missing: ('PEER' | 'SUPERVISEE')[] = []
  if (!available.some((c) => c.key === 'PEER')) missing.push('PEER')
  if (!available.some((c) => c.key === 'SUPERVISEE')) missing.push('SUPERVISEE')

  return { finalScore, proposedRaise: raiseForScore(finalScore, config.raiseBands), components, missing }
}
