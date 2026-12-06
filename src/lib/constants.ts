// ============================================================
// 360° Performance Appraisal — domain constants
// Mirrors the official "360-Degree Performance Evaluation" form:
// 6 competency sections (27 rated items), time-spent interaction,
// 1–5 rating scale, goals with Option 1/2/3 assessments,
// summary comments and the signature block.
// ============================================================

import { localizedList, localizedRecord } from '@/lib/i18n'

export const DEPARTMENTS = [
  'Executive Management',
  'Programs',
  'Case Management',
  'Finance & Administration',
  'Human Resources',
  'Communications & Fundraising',
] as const

// ------------------------------------------------------------
// Rating definitions (as printed on the form)
// ------------------------------------------------------------
export const RATING_SCALE: { value: number; label: string; description: string }[] = localizedList([
  {
    value: 5,
    label: 'Exceptional',
    description:
      'Consistently exceeds all relevant performance standards. Provides leadership, fosters teamwork, is highly productive, innovative, responsive, and generates top-quality work.',
  },
  {
    value: 4,
    label: 'Exceeds Expectations',
    description:
      'Consistently meets and often exceeds all relevant performance standards. Shows initiative and versatility, works collaboratively, has strong technical & interpersonal skills, or has achieved significant improvement in these areas.',
  },
  {
    value: 3,
    label: 'Meets Expectations',
    description: 'Meets all relevant performance standards. Seldom exceeds or falls short of desired results or objectives.',
  },
  {
    value: 2,
    label: 'Below Expectations',
    description:
      'Sometimes meets the performance standards. Seldom exceeds and often falls short of desired results. Performance has declined significantly, or the employee has not sustained adequate improvement, as required, since the last performance review.',
  },
  {
    value: 1,
    label: 'Needs Improvement',
    description: 'Consistently falls short of performance standards.',
  },
], ['label', 'description'])

// ------------------------------------------------------------
// The six competency sections with all 27 rated items
// ------------------------------------------------------------
export type FormSection = { key: string; title: string; items: { key: string; text: string }[] }

const FORM_SECTIONS_EN: FormSection[] = [
  {
    key: 'quality',
    title: 'Quality of Work',
    items: [
      { key: 'q1', text: 'Sets high standards for quality of work output' },
      { key: 'q2', text: 'Seeks feedback to ensure high-quality work' },
      { key: 'q3', text: 'Helps others improve the quality of their work' },
    ],
  },
  {
    key: 'communication',
    title: 'Communication',
    items: [
      { key: 'c1', text: 'Communicates well orally and in written form' },
      { key: 'c2', text: 'Displays good listening skills' },
      { key: 'c3', text: 'Shares information freely with others' },
    ],
  },
  {
    key: 'teamwork',
    title: 'Team Work',
    items: [
      { key: 't1', text: 'Contributes positively to team' },
      { key: 't2', text: 'Helps define team roles to maximize output' },
      { key: 't3', text: 'Can be counted on to complete tasks correctly' },
    ],
  },
  {
    key: 'leadership',
    title: 'Personal Qualifications and Leadership',
    items: [
      { key: 'l1', text: 'Presents a positive image to outsiders' },
      { key: 'l2', text: 'Is friendly and easy to work with' },
      { key: 'l3', text: 'Adapts well to change' },
      { key: 'l4', text: 'Has high professional and ethical standards & is accountable' },
      { key: 'l5', text: 'Provides direction and instructions as and when required' },
      { key: 'l6', text: 'Is able to problem solve & make fair decisions' },
      { key: 'l7', text: 'Ensures that INARA has a long-term strategy that achieves its mission and makes consistent and timely progress' },
      { key: 'l8', text: 'Demonstrates quality of analysis and judgment in program planning, implementation, and evaluation' },
      { key: 'l9', text: 'Executes legal documents appropriately, where required' },
      { key: 'l10', text: 'Assures adequate control and accounting of all funds, including developing and maintaining sound financial practices' },
      { key: 'l11', text: 'Works with the staff, Finance, and the board in preparing a budget and ensures that the organization operates within budget guidelines' },
      { key: 'l12', text: 'Establishes and makes use of an effective management team' },
    ],
  },
  {
    key: 'initiative',
    title: 'Initiative',
    items: [
      { key: 'i1', text: 'Recognizes opportunities and initiates actions to capitalize on them' },
      { key: 'i2', text: 'Looks for new and productive ways to make an impact' },
      { key: 'i3', text: 'Uses sound judgment on when to take action and when to seek guidance or approval' },
    ],
  },
  {
    key: 'innovation',
    title: 'Innovative Thinking',
    items: [
      { key: 'n1', text: 'Is on-the-lookout for new and innovative approaches that will improve efficiency' },
      { key: 'n2', text: 'Embraces and champions new ideas and encourages others to do likewise' },
      { key: 'n3', text: 'Recognizes and rewards people and teams who are creative and innovative' },
    ],
  },
]

export const FORM_SECTIONS: FormSection[] = FORM_SECTIONS_EN.map((section) => {
  const out = localizedList([section], ['title'])[0]
  out.items = localizedList(section.items, ['text'])
  return out
})

export const ALL_ITEMS = FORM_SECTIONS.flatMap((s) => s.items)

export type Ratings = Record<string, number> // itemKey (q1…n3) -> 1..5
export type SectionComments = Record<string, string> // sectionKey -> "Your comments"
// A goal as planned at the start of a cycle (before it is assessed).
export type PlannedGoal = {
  id: string
  description: string
  measurement: string
  // Set when the supervisor added the goal: only the supervisor can change it.
  addedBy?: 'SUPERVISOR'
  addedByName?: string
}

export const GOAL_STATUS_LABELS: Record<string, string> = localizedRecord({
  DRAFT: 'Draft',
  SUBMITTED: 'Awaiting approval',
  APPROVED: 'Approved',
  RETURNED: 'Returned for changes',
})

export type Goal = {
  id: string
  description: string
  measurement: string
  selfRating: number | null // Option 1 | 2 | 3
  managerRating?: number | null // Option 1 | 2 | 3, completed by the supervisor
}

// ------------------------------------------------------------
// GOALS AND PERFORMANCE OBJECTIVES — assessment options
// (Appendix 2 of the form)
// ------------------------------------------------------------
export const GOAL_OPTIONS: { value: number; label: string; short: string; description: string }[] = localizedList([
  {
    value: 3,
    label: 'Option 3',
    short: 'Exceeds goals',
    description:
      'Sets the standard for high performance in the group. Sets high goals. Exceeds agreed-upon performance goals. Makes significant contributions to improving organizational efficiency and effectiveness.',
  },
  {
    value: 2,
    label: 'Option 2',
    short: 'Meets goals',
    description:
      'Meets all or the majority of agreed-upon performance goals. Is self-directed in accomplishing work according to expected standards and timelines. Makes strong contributions to improving organizational efficiency and effectiveness.',
  },
  {
    value: 1,
    label: 'Option 1',
    short: 'Limited progress',
    description:
      'Meets some or a few of the agreed-upon performance goals. Requires guidance to complete work according to expected standards and timelines. Makes limited or no contributions to improving organizational efficiency and effectiveness. If very few or no goals were met, a Performance Improvement Plan (PIP) is strongly advised.',
  },
], ['label', 'short', 'description'])

// ------------------------------------------------------------
// Time spent interacting with the employee (top of the form)
// ------------------------------------------------------------
export const TIME_SPENT_OPTIONS: { value: string; label: string }[] = localizedList([
  { value: 'EVERY_DAY', label: 'Every Day' },
  { value: 'FEW_TIMES_A_WEEK', label: 'A few times a week' },
  { value: 'FEW_TIMES_A_MONTH', label: 'A few times a month' },
  { value: 'EVERY_FEW_MONTHS', label: 'Every few months' },
  { value: 'NA', label: 'N.A. (Never)' },
], ['label'])

// ------------------------------------------------------------
// 360° routing and scoring
// ------------------------------------------------------------
// Weighting of the four perspectives in the final score. When a component is
// not applicable (e.g. the employee has no direct reports), the remaining
// weights are re-normalized proportionally.
export const RELATIONSHIP_LABELS: Record<string, string> = localizedRecord({
  SUPERVISOR: 'Supervisor',
  PEER: 'Colleague (same supervisor)',
  SUPERVISEE: 'Direct report (upward)',
})

// Average over every rated item (1..5) of the 27-item form.
export function averageRatings(ratings: Ratings): number | null {
  const values = Object.values(ratings).filter((v) => typeof v === 'number' && v >= 1 && v <= 5)
  if (values.length === 0) return null
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100
}

// Average of the items of one section.
export function sectionScore(ratings: Ratings, sectionKey: string): number | null {
  const section = FORM_SECTIONS.find((s) => s.key === sectionKey)
  if (!section) return null
  const values = section.items.map((i) => ratings[i.key]).filter((v) => typeof v === 'number' && v >= 1 && v <= 5)
  if (values.length === 0) return null
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100
}

// Item texts that are still missing a valid 1..5 rating.
export function missingItems(ratings: Ratings): string[] {
  return ALL_ITEMS.filter((i) => typeof ratings[i.key] !== 'number' || ratings[i.key] < 1 || ratings[i.key] > 5).map(
    (i) => i.text
  )
}

export function ratingLabel(value: number | null | undefined): string {
  if (typeof value !== 'number') return '—'
  return RATING_SCALE.find((r) => r.value === value)?.label ?? '—'
}

export function goalOptionLabel(value: number | null | undefined): string {
  if (typeof value !== 'number') return '—'
  const opt = GOAL_OPTIONS.find((o) => o.value === value)
  return opt ? `${opt.label} — ${opt.short}` : '—'
}

export function timeSpentLabel(value: string | null | undefined): string {
  if (!value) return '—'
  return TIME_SPENT_OPTIONS.find((t) => t.value === value)?.label ?? value
}
