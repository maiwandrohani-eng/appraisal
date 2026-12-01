import { db } from '@/lib/db'
import type { PlannedGoal } from '@/lib/constants'

export type CycleStatus = 'PLANNING' | 'APPRAISAL' | 'CLOSED'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// H1 = 1 Jan – 30 Jun, H2 = 1 Jul – 31 Dec (dates stored at UTC midnight).
export function cycleDates(year: number, half: 1 | 2) {
  return half === 1
    ? { startDate: new Date(Date.UTC(year, 0, 1)), endDate: new Date(Date.UTC(year, 5, 30)) }
    : { startDate: new Date(Date.UTC(year, 6, 1)), endDate: new Date(Date.UTC(year, 11, 31)) }
}

const fmt = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`

// "H1 2026 · 1 Jan – 30 Jun 2026" — the label is also the appraisal's period,
// so every screen that shows the period shows its dates too.
export function cycleLabel(year: number, half: 1 | 2) {
  const { startDate, endDate } = cycleDates(year, half)
  return `H${half} ${year} · ${fmt(startDate)} – ${fmt(endDate)} ${year}`
}

export async function createCycle(year: number, half: 1 | 2, status: CycleStatus = 'PLANNING') {
  return db.cycle.create({ data: { year, half, label: cycleLabel(year, half), status, ...cycleDates(year, half) } })
}

// The cycle whose 360° appraisal is open right now (at most one).
export function getOpenAppraisalCycle() {
  return db.cycle.findFirst({ where: { status: 'APPRAISAL' } })
}

// The cycle dashboards report on: the open appraisal, otherwise the most
// recent cycle that has reached the appraisal stage.
export async function getCurrentCycle() {
  return (
    (await getOpenAppraisalCycle()) ??
    (await db.cycle.findFirst({ where: { status: 'CLOSED' }, orderBy: { startDate: 'desc' } })) ??
    (await db.cycle.findFirst({ orderBy: { startDate: 'desc' } }))
  )
}

export function parsePlannedGoals(raw: string | null | undefined): PlannedGoal[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PlannedGoal[]) : []
  } catch {
    return []
  }
}

export function cycleDTO(c: {
  id: string
  year: number
  half: number
  label: string
  startDate: Date
  endDate: Date
  status: string
  planningDeadline?: Date | null
  selfAssessmentDeadline?: Date | null
  reviewDeadline?: Date | null
}) {
  return {
    id: c.id,
    year: c.year,
    half: c.half,
    label: c.label,
    startDate: c.startDate,
    endDate: c.endDate,
    status: c.status as CycleStatus,
    planningDeadline: c.planningDeadline ?? null,
    selfAssessmentDeadline: c.selfAssessmentDeadline ?? null,
    reviewDeadline: c.reviewDeadline ?? null,
  }
}
