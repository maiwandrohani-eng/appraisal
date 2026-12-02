import { getSetting, setSetting } from '@/lib/settings'

// Scoring weights and the score → raise table, editable by the administrator.
// Stored as a setting; the defaults reproduce the original fixed rules.
export type Weights = { supervisor: number; peer: number; supervisee: number; self: number }
export type RaiseBand = { minScore: number; raise: number } // from this final score upward → raise %
export type ScoringConfig = { weights: Weights; raiseBands: RaiseBand[] }

export const DEFAULT_SCORING: ScoringConfig = {
  weights: { supervisor: 40, peer: 25, supervisee: 25, self: 10 },
  raiseBands: [
    { minScore: 0, raise: 1 },
    { minScore: 2, raise: 2 },
    { minScore: 3, raise: 3 },
    { minScore: 3.5, raise: 4 },
    { minScore: 4.5, raise: 5 },
  ],
}

const KEY = 'scoringConfig'

// Returns an error message, or null when the configuration is valid.
export function validateScoring(c: unknown): string | null {
  const cfg = c as ScoringConfig
  if (!cfg || typeof cfg !== 'object' || !cfg.weights || !Array.isArray(cfg.raiseBands)) return 'Invalid scoring settings.'
  const w = cfg.weights
  const parts = [w.supervisor, w.peer, w.supervisee, w.self]
  if (parts.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) return 'Each weight must be between 0 and 100.'
  if (Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100 !== 100) return 'The four weights must add up to 100%.'
  if (w.supervisor <= 0) return 'The supervisor weight must be above 0 (every appraisal has a supervisor review).'
  const bands = cfg.raiseBands
  if (bands.length < 1 || bands.length > 10) return 'Use between 1 and 10 raise bands.'
  for (const [i, b] of bands.entries()) {
    if (!Number.isFinite(b.minScore) || b.minScore < 0 || b.minScore > 5) return `Band ${i + 1}: the score must be between 0 and 5.`
    if (!Number.isFinite(b.raise) || b.raise < 0 || b.raise > 20) return `Band ${i + 1}: the raise must be between 0% and 20%.`
    if (i > 0 && b.minScore <= bands[i - 1].minScore) return 'Raise bands must go up in score (each band starts higher than the one before).'
  }
  if (bands[0].minScore !== 0) return 'The first band must start at a score of 0, so every score gets a raise proposal.'
  return null
}

export async function getScoringConfig(): Promise<ScoringConfig> {
  try {
    const parsed = JSON.parse((await getSetting(KEY)) ?? 'null')
    if (parsed && !validateScoring(parsed)) return parsed as ScoringConfig
  } catch {
    /* fall back to defaults */
  }
  return DEFAULT_SCORING
}

export async function setScoringConfig(cfg: ScoringConfig) {
  await setSetting(KEY, JSON.stringify(cfg))
}

export function raiseForScore(score: number, bands: RaiseBand[]): number {
  let raise = bands[0]?.raise ?? 0
  for (const b of bands) if (score >= b.minScore) raise = b.raise
  return raise
}

export const maxRaise = (cfg: ScoringConfig) => Math.max(...cfg.raiseBands.map((b) => b.raise))

// "supervisor 40% · colleague 25% · direct report 25% · self 10%"
export function describeWeights(w: Weights) {
  return `supervisor ${w.supervisor}% · colleague ${w.peer}% · direct report ${w.supervisee}% · self ${w.self}%`
}
