'use client'

import { FORM_SECTIONS, GOAL_OPTIONS, NA_SCORE, RATING_NA, RATING_SCALE, RELATIONSHIP_LABELS, TIME_SPENT_OPTIONS, averageRatings, sectionScore } from '@/lib/constants'
import type { Goal, Ratings, SectionComments } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ITEM_HELP, SECTION_HELP, type Help } from '@/lib/form-help'
import { tr } from '@/lib/i18n'
import { RichText } from '@/components/ui/rich-text'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { plainLength } from '@/lib/rich-text'

// ============================================================
// Shared types used across the appraisal views
// ============================================================
export type EmployeeDTO = {
  id: string
  code: string
  fullName: string
  email: string
  position: string
  department: string
  phone: string | null
  hireDate: string | Date | null
  supervisorId: string | null
  supervisorName: string | null
  isHR: boolean
  active?: boolean
  leftAt?: string | Date | null
}

export type { Goal, Ratings, SectionComments }

export type CycleDTO = {
  id: string
  year: number
  half: number
  label: string
  startDate: string
  endDate: string
  status: 'PLANNING' | 'APPRAISAL' | 'CLOSED'
  planningDeadline?: string | null
  selfAssessmentDeadline?: string | null
  reviewDeadline?: string | null
}

export function CycleBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    PLANNING: { label: tr('Goal planning'), cls: 'bg-sky-100 text-sky-800' },
    APPRAISAL: { label: tr('Appraisal open'), cls: 'bg-amber-100 text-amber-800' },
    CLOSED: { label: tr('Closed'), cls: 'bg-stone-200 text-stone-700' },
  }
  const item = map[status] ?? { label: status, cls: 'bg-muted text-muted-foreground' }
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', item.cls)}>{item.label}</span>
}

export function GoalPlanBadge({ status }: { status: string | null }) {
  const map: Record<string, { label: string; cls: string }> = {
    NONE: { label: tr('Not started'), cls: 'bg-muted text-muted-foreground' },
    DRAFT: { label: tr('Draft'), cls: 'bg-stone-200 text-stone-700' },
    SUBMITTED: { label: tr('Awaiting approval'), cls: 'bg-amber-100 text-amber-800' },
    APPROVED: { label: tr('Approved'), cls: 'bg-emerald-100 text-emerald-800' },
    RETURNED: { label: tr('Returned for changes'), cls: 'bg-red-100 text-red-800' },
  }
  const item = map[status ?? 'NONE'] ?? map.NONE
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', item.cls)}>{item.label}</span>
}

export type ReviewTask = {
  id: string
  relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE'
  status: 'PENDING' | 'COMPLETED'
  timeSpent: string | null
  myScore: number | null
  myRatings: Ratings | null
  myComments: SectionComments | null
  completedAt: string | null
  createdAt: string
  subject: EmployeeDTO
  appraisal: {
    id: string
    period: string
    status: string
    submittedAt: string | null
    selfRatings: Ratings
    selfComments: SectionComments
    goals: Goal[]
    employeeSummary: string | null
  }
}

export function avgOf(ratings: Ratings): number | null {
  return averageRatings(ratings)
}

export function scoreColor(score: number | null | undefined): string {
  if (score == null) return 'bg-muted text-muted-foreground'
  if (score < 2) return 'bg-red-100 text-red-700'
  if (score < 3) return 'bg-orange-100 text-orange-700'
  if (score < 3.5) return 'bg-amber-100 text-amber-700'
  if (score < 4.5) return 'bg-emerald-100 text-emerald-700'
  return 'bg-emerald-600 text-white'
}

const AVATAR_SHADES = [
  'bg-brand-100 text-brand-700',
  'bg-cyan-100 text-cyan-800',
  'bg-emerald-100 text-emerald-700',
  'bg-lime-100 text-lime-700',
  'bg-stone-200 text-stone-700',
  'bg-amber-100 text-amber-700',
]

export function Initials({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
  const shade = AVATAR_SHADES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_SHADES.length]
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'sm' && 'h-8 w-8 text-xs',
        size === 'md' && 'h-10 w-10 text-sm',
        size === 'lg' && 'h-12 w-12 text-base',
        shade
      )}
    >
      {initials}
    </div>
  )
}

export function ScorePill({ score, label }: { score: number | null | undefined; label?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', scoreColor(score))}>
      {label ? `${label} ` : ''}
      {score != null ? score.toFixed(2).replace(/\.?0+$/, '') : '—'}
    </span>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    DRAFT: { label: tr('Draft'), cls: 'bg-stone-200 text-stone-700' },
    SUBMITTED: { label: tr('In 360° review'), cls: 'bg-amber-100 text-amber-800' },
    COMPLETED: { label: tr('Completed'), cls: 'bg-emerald-100 text-emerald-800' },
    PENDING: { label: tr('Pending'), cls: 'bg-amber-100 text-amber-800' },
    SKIPPED: { label: tr('Skipped'), cls: 'bg-stone-200 text-stone-700' },
  }
  const item = map[status] ?? { label: status, cls: 'bg-muted text-muted-foreground' }
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', item.cls)}>{item.label}</span>
}

export function RelationshipBadge({ relationship }: { relationship: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    SUPERVISOR: { label: tr('Supervisor review'), cls: 'bg-brand-100 text-brand-800' },
    PEER: { label: tr('Colleague review'), cls: 'bg-cyan-100 text-cyan-800' },
    SUPERVISEE: { label: tr('Upward review'), cls: 'bg-emerald-100 text-emerald-800' },
  }
  const item = map[relationship] ?? { label: RELATIONSHIP_LABELS[relationship] ?? relationship, cls: 'bg-muted text-muted-foreground' }
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', item.cls)}>{item.label}</span>
}

export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon?: React.ReactNode
  title: string
  description: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      {icon ? <div className="mb-3 text-muted-foreground">{icon}</div> : null}
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  )
}

// ------------------------------------------------------------
// 1–5 (+ N/A) rating control for the 27 form items
// ------------------------------------------------------------
export function RatingControl({
  value,
  onChange,
  size = 'md',
}: {
  value: number | null
  onChange: (value: number) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr('Rating')}>
      {RATING_SCALE.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          title={option.label}
          aria-label={option.label}
          aria-pressed={value === option.value}
          className={cn(
            'rounded-lg border font-semibold transition-colors',
            size === 'sm' ? 'h-8 w-8 text-xs' : 'h-9 w-9 text-sm',
            value === option.value
              ? 'border-brand-700 bg-brand-700 text-white'
              : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
          )}
        >
          {option.value}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange(RATING_NA)}
        title={tr('Not applicable to this employee (counts as {score})', { score: NA_SCORE })}
        aria-label={tr('Not applicable')}
        aria-pressed={value === RATING_NA}
        className={cn(
          'rounded-lg border px-2 font-semibold transition-colors',
          size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm',
          value === RATING_NA
            ? 'border-slate-600 bg-slate-600 text-white'
            : 'border-border bg-card text-muted-foreground hover:border-slate-500 hover:text-slate-700'
        )}
      >
        {tr('N/A')}
      </button>
    </div>
  )
}

// ------------------------------------------------------------
// One competency section of the form (editable) — all items rated
// 1–5 plus the "Your comments" box, exactly as on the paper form.
// ------------------------------------------------------------
// "?" help: opens on hover (mouse), tap (touch) or keyboard focus and shows
// what the statement means and an example.
export function HelpTip({ help, label }: { help: Help | undefined; label: string }) {
  const [open, setOpen] = useState(false)
  if (!help) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={tr('What does “{label}” mean?', { label: label })}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onClick={(e) => {
            e.preventDefault()
            setOpen((o) => !o)
          }}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-80 space-y-2 p-3 text-sm"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <p>
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr('What it means')}</span>
          {help.meaning}
        </p>
        <p>
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr('For example')}</span>
          {help.example}
        </p>
      </PopoverContent>
    </Popover>
  )
}

export function SectionEditor({
  sectionKey,
  index,
  ratings,
  comments,
  onRate,
  onComment,
}: {
  sectionKey: string
  index: number
  ratings: Ratings
  comments: SectionComments
  onRate: (itemKey: string, value: number) => void
  onComment: (sectionKey: string, value: string) => void
}) {
  const section = FORM_SECTIONS.find((s) => s.key === sectionKey)!
  const score = sectionScore(ratings, sectionKey)
  const rated = section.items.filter((i) => typeof ratings[i.key] === 'number').length
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-3">
        <h3 className="text-sm font-bold tracking-tight">
          <span className="me-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
            {index}
          </span>
          {section.title}
          <span className="ms-1.5 inline-flex align-middle">
            <HelpTip help={SECTION_HELP[section.key]} label={section.title} />
          </span>
        </h3>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {tr('{rated}/{items} rated', { rated: rated, items: section.items.length })}
          </span>
          <ScorePill score={score} />
        </div>
      </div>
      <div className="divide-y">
        {section.items.map((item) => (
          <div key={item.key} className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <p className="flex items-start gap-1.5 text-sm leading-snug">
              <span>{item.text}</span>
              <HelpTip help={ITEM_HELP[item.key]} label={item.text} />
            </p>
            <div className="shrink-0">
              <RatingControl size="sm" value={ratings[item.key] ?? null} onChange={(v) => onRate(item.key, v)} />
            </div>
          </div>
        ))}
      </div>
      <div className="border-t bg-muted/20 px-4 py-3">
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Your comments')}</label>
        <RichTextEditor
          value={comments[sectionKey] ?? ''}
          onChange={(v) => onComment(sectionKey, v)}
          rows={2}
          placeholder={tr('Comments on {toLowerCase} (optional)', { toLowerCase: section.title.toLowerCase() })}
          className="bg-background"
        />
      </div>
    </div>
  )
}

// ------------------------------------------------------------
// Read-only display of one person's ratings for one section
// (item, rating number + label), plus the section comment.
// ------------------------------------------------------------
export function SectionReadOnly({
  sectionKey,
  ratings,
  comments,
  title,
}: {
  sectionKey: string
  ratings: Ratings
  comments?: SectionComments
  title?: string
}) {
  const section = FORM_SECTIONS.find((s) => s.key === sectionKey)!
  const score = sectionScore(ratings, sectionKey)
  const comment = comments?.[sectionKey]
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <h4 className="text-sm font-bold tracking-tight">{title ?? section.title}</h4>
        <ScorePill score={score} />
      </div>
      <div className="divide-y">
        {section.items.map((item) => {
          const value = ratings[item.key]
          const label = RATING_SCALE.find((r) => r.value === value)?.label
          return (
            <div key={item.key} className="flex items-center justify-between gap-3 px-4 py-2">
              <p className="text-sm leading-snug">{item.text}</p>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                  value === RATING_NA
                    ? 'bg-slate-100 text-slate-600'
                    : typeof value === 'number'
                      ? scoreColor(value)
                      : 'bg-muted text-muted-foreground'
                )}
                title={value === RATING_NA ? tr('Not applicable to this employee (counts as {score})', { score: NA_SCORE }) : undefined}
              >
                {value === RATING_NA
                  ? `${tr('N/A')} · ${tr('Not applicable')}`
                  : typeof value === 'number'
                    ? `${value} · ${label}`
                    : '—'}
              </span>
            </div>
          )
        })}
      </div>
      {plainLength(comment) > 0 && (
        <RichText value={comment} className="border-t bg-muted/20 px-4 py-2.5 text-sm text-muted-foreground" />
      )}
    </div>
  )
}

// ------------------------------------------------------------
// Comparison grid: rows = the six sections, columns = the
// perspectives (self, supervisor, colleague, upward…).
// ------------------------------------------------------------
export function SectionComparison({ perspectives }: { perspectives: { label: string; ratings: Ratings | null }[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-start">
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Section')}</th>
            {perspectives.map((p) => (
              <th key={p.label} className="px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {FORM_SECTIONS.map((section) => (
            <tr key={section.key}>
              <td className="px-3 py-2 font-medium">{section.title}</td>
              {perspectives.map((p) => {
                const score = p.ratings ? sectionScore(p.ratings, section.key) : null
                return (
                  <td key={p.label} className="px-3 py-2 text-center">
                    <span
                      className={cn(
                        'inline-flex min-w-10 justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
                        scoreColor(score)
                      )}
                    >
                      {score != null ? score.toFixed(1) : '—'}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ------------------------------------------------------------
// Option 1 / 2 / 3 control for the goal assessment (self & manager)
// ------------------------------------------------------------
export function GoalOptionControl({ value, onChange }: { value: number | null; onChange: (value: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Goal assessment option')}>
      {GOAL_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          title={option.description}
          aria-pressed={value === option.value}
          className={cn(
            'rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors',
            value === option.value
              ? 'border-brand-700 bg-brand-700 text-white'
              : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
          )}
        >
          {option.label}
          <span className={cn('ms-1 font-normal', value === option.value ? 'text-brand-50' : 'text-muted-foreground')}>
            · {option.short}
          </span>
        </button>
      ))}
    </div>
  )
}

export function GoalOptionBadge({ value }: { value: number | null | undefined }) {
  const option = GOAL_OPTIONS.find((o) => o.value === value)
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        value === 3 ? 'bg-emerald-600 text-white' : value === 2 ? 'bg-emerald-100 text-emerald-800' : value === 1 ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground'
      )}
    >
      {option ? `${option.label} · ${option.short}` : '—'}
    </span>
  )
}

// ------------------------------------------------------------
// Time spent interacting with the employee (top of the 360° form)
// ------------------------------------------------------------
export function TimeSpentControl({ value, onChange }: { value: string | null; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Time spent interacting with the employee')}>
      {TIME_SPENT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
            value === option.value
              ? 'border-brand-700 bg-brand-700 text-white'
              : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// Compact list of section comments from one reviewer.
export function SectionCommentList({ comments, who }: { comments: SectionComments; who?: string }) {
  const entries = FORM_SECTIONS.map((s) => ({ section: s.title, comment: comments[s.key] })).filter(
    (e) => plainLength(e.comment) > 0
  )
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">{who ? tr('{who} left no comments.', { who: who }) : tr('No comments provided.')}</p>
  return (
    <div className="grid gap-1.5">
      {entries.map((e) => (
        <div key={e.section} className="text-sm">
          <p className="font-medium">{e.section}:</p>
          <RichText value={e.comment} className="text-muted-foreground" />
        </div>
      ))}
    </div>
  )
}

// Goals table (read-only) with self and/or manager option columns.
export function GoalsTable({ goals, showManager = false }: { goals: Goal[]; showManager?: boolean }) {
  if (goals.length === 0) return <p className="text-sm text-muted-foreground">{tr('No goals were recorded for this period.')}</p>
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-start">
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Description of goal')}</th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Criteria for measurement')}</th>
            <th className="px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Self-assessment')}</th>
            {showManager && (
              <th className="px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Manager’s assessment')}</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {goals.map((g, i) => (
            <tr key={g.id ?? i}>
              <td className="px-3 py-2.5 align-top">
                <div className="flex gap-1.5">
                  <span className="font-semibold text-muted-foreground">{i + 1}.</span>
                  <RichText value={g.description} className="min-w-0 flex-1" />
                </div>
              </td>
              <td className="px-3 py-2.5 align-top text-muted-foreground">
                <RichText value={g.measurement} />
              </td>
              <td className="px-3 py-2.5 text-center">
                <GoalOptionBadge value={g.selfRating ?? null} />
              </td>
              {showManager && (
                <td className="px-3 py-2.5 text-center">
                  <GoalOptionBadge value={g.managerRating ?? null} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
