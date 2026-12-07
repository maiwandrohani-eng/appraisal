'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { FORM_SECTIONS, GOAL_OPTIONS, timeSpentLabel } from '@/lib/constants'
import type { Ratings, SectionComments } from '@/lib/constants'
import { cn } from '@/lib/utils'
import {
  GoalsTable,
  Initials,
  RelationshipBadge,
  SectionComparison,
  SectionEditor,
  TimeSpentControl,
  avgOf,
  type ReviewTask,
} from './shared'
import { tr, trPeriod } from '@/lib/i18n'

// Dialog in which a reviewer completes the full 360° form about a colleague:
// time spent, all 27 competency items with a comment per section — and, for
// the supervisor, the manager's part of the appraisal form (the Manager's
// Assessment option per goal, the overall rating, the manager summary
// comment and the supervisor signature).
export function ReviewDialog({
  task,
  open,
  onOpenChange,
  onCompleted,
}: {
  task: ReviewTask | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: () => void
}) {
  const { toast } = useToast()
  const [timeSpent, setTimeSpent] = useState('')
  const [ratings, setRatings] = useState<Ratings>({})
  const [comments, setComments] = useState<SectionComments>({})
  const [managerGoalRatings, setManagerGoalRatings] = useState<Record<string, number>>({})
  const [overallRating, setOverallRating] = useState<number | null>(null)
  const [managerSummary, setManagerSummary] = useState('')
  const [managerSignature, setManagerSignature] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const readOnly = task?.status === 'COMPLETED'
  const isSupervisor = task?.relationship === 'SUPERVISOR'

  useEffect(() => {
    setTimeSpent(task?.timeSpent ?? '')
    setRatings(task?.myRatings ?? {})
    setComments(task?.myComments ?? {})
    setManagerGoalRatings({})
    setOverallRating(null)
    setManagerSummary('')
    setManagerSignature('')
  }, [task?.id, task?.timeSpent, task?.myRatings, task?.myComments])

  if (!task) return null
  const subject = task.subject
  const selfScore = avgOf(task.appraisal.selfRatings)
  const myScore = avgOf(ratings)
  const allRated = FORM_SECTIONS.every((s) => s.items.every((i) => typeof ratings[i.key] === 'number'))
  const goalsRated =
    !isSupervisor || task.appraisal.goals.every((g) => typeof managerGoalRatings[g.id] === 'number')
  // The overall rating and signature belong to the supervisor's part of the
  // form only — colleague and upward reviewers never see those fields.
  const canSubmit =
    !!timeSpent && allRated && (!isSupervisor || (goalsRated && overallRating != null && managerSignature.trim().length >= 2))

  function rate(itemKey: string, value: number) {
    setRatings((r) => ({ ...r, [itemKey]: value }))
  }
  function comment(sectionKey: string, value: string) {
    setComments((c) => ({ ...c, [sectionKey]: value }))
  }

  async function submit() {
    if (!task) return
    setSubmitting(true)
    try {
      const body: Record<string, unknown> = { timeSpent, ratings, comments }
      if (isSupervisor) {
        body.managerGoalRatings = managerGoalRatings
        body.overallRating = overallRating
        body.managerSummary = managerSummary
        body.managerSignature = managerSignature
      }
      const res = await api<{ appraisalCompleted: boolean; finalScore: number | null; proposedRaise: number | null }>(
        `/api/reviews/${task.id}`,
        { method: 'POST', body: JSON.stringify(body) }
      )
      toast({
        title: tr('Review submitted'),
        description: res.appraisalCompleted
          ? tr('All reviews are in — the appraisal of {fullName} is finalized with a final score of {finalScore} and a proposed raise of {proposedRaise}%. The HR dashboard now holds the full final appraisal.', { fullName: subject.fullName, finalScore: res.finalScore?.toFixed(2), proposedRaise: res.proposedRaise })
          : tr('Your {x} review of {fullName} was recorded.', { x: task.relationship === 'SUPERVISOR' ? 'manager' : task.relationship === 'PEER' ? 'colleague' : 'upward', fullName: subject.fullName }),
      })
      onOpenChange(false)
      onCompleted()
    } catch (err) {
      toast({ title: tr('Could not submit review'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <RelationshipBadge relationship={task.relationship} />
            <span>{readOnly ? tr('Your review of {fullName}', { fullName: subject.fullName }) : tr('360° review of {fullName}', { fullName: subject.fullName })}</span>
          </DialogTitle>
          <DialogDescription>
            {tr('{period} · submitted {submittedAt}', { period: trPeriod(task.appraisal.period), submittedAt: formatDate(task.appraisal.submittedAt) })}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[68vh] pe-3">
          <div className="space-y-5 pb-1">
            {/* Confidentiality note from the form */}
            {!readOnly && (
              <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {tr('As someone who works with this person on a regular basis, your feedback is useful to the overall review process. Your identity will stay confidential and will not be revealed.')}
              </p>
            )}

            {/* Employee header from the form: employee name, relation, your name, time spent */}
            <div className="flex items-start gap-3 rounded-xl border bg-muted/40 p-4">
              <Initials name={subject.fullName} size="lg" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{subject.fullName}</p>
                <p className="text-muted-foreground">
                  {subject.position} · {subject.department}
                </p>
                <p className="text-muted-foreground">{tr('Reports to: {x}', { x: subject.supervisorName ?? '—' })}</p>
                {subject.hireDate && <p className="text-muted-foreground">{tr('Since {hireDate}', { hireDate: formatDate(subject.hireDate) })}</p>}
              </div>
            </div>

            {/* Time spent — required when completing the form */}
            <div className="space-y-2">
              <Label className="text-sm">{tr('Time spent — your interaction with this employee *')}</Label>
              {readOnly ? (
                <p className="text-sm text-muted-foreground">{timeSpentLabel(timeSpent)}</p>
              ) : (
                <TimeSpentControl value={timeSpent || null} onChange={setTimeSpent} />
              )}
            </div>

            <Separator />

            {/* The employee's self-assessment (goals + summary) */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">{tr('Self-assessment by {x}', { x: subject.fullName.split(' ')[0] })}</h3>
              <SectionComparison perspectives={[{ label: tr('Self'), ratings: task.appraisal.selfRatings }]} />
              {selfScore != null && (
                <p className="text-xs text-muted-foreground">
                  {tr('Self-assessment average:')} <span className="font-semibold">{selfScore.toFixed(2)}</span>/5
                </p>
              )}
              <GoalsTable goals={task.appraisal.goals} />
              {task.appraisal.employeeSummary && (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Employee summary comment')}</p>
                  <RichText value={task.appraisal.employeeSummary} />
                </div>
              )}
            </div>

            <Separator />

            {/* Reviewer's own assessment of the 27 items */}
            {readOnly ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{tr('Your submitted review')}</h3>
                  <p className="text-xs text-muted-foreground">
                    {tr('Your average:')} <span className="font-semibold">{myScore?.toFixed(2)}</span>{tr('/5 · submitted{x}{completedAt}', { x: ' ', completedAt: formatDate(task.completedAt) })}
                  </p>
                </div>
                <SectionComparison
                  perspectives={[
                    { label: tr('Self'), ratings: task.appraisal.selfRatings },
                    { label: tr('You'), ratings: ratings },
                  ]}
                />
                <GoalsTable goals={task.appraisal.goals} showManager={isSupervisor} />
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold">{tr('Your assessment of {x}', { x: subject.fullName.split(' ')[0] })}</h3>
                  <p className="text-xs text-muted-foreground">
                    {tr('Rate every item independently of the self-assessment above. 5 = Exceptional, 3 = Meets Expectations, 1 = Needs Improvement.')}{' '}
                    {tr('N/A = not applicable to this employee (counts as 3).')}
                  </p>
                </div>
                {FORM_SECTIONS.map((section, i) => (
                  <SectionEditor
                    key={section.key}
                    sectionKey={section.key}
                    index={i + 1}
                    ratings={ratings}
                    comments={comments}
                    onRate={rate}
                    onComment={comment}
                  />
                ))}

                {/* Manager's part of the appraisal form — supervisor only */}
                {isSupervisor && (
                  <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4">
                    <h3 className="text-sm font-bold">{tr('Manager’s Assessment (supervisor section of the form)')}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {tr('Discuss and agree on a rating for each of the employee’s goals, then set the overall rating.')}
                    </p>

                    <div className="mt-4 space-y-3">
                      {task.appraisal.goals.map((g, i) => (
                        <div key={g.id} className="rounded-lg border bg-card p-3">
                          <div className="flex gap-1.5 text-sm font-medium">
                            <span className="font-semibold text-muted-foreground">{i + 1}.</span>
                            <RichText value={g.description} className="min-w-0 flex-1" />
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            <p className="font-medium text-foreground">{tr('Measured by:')}</p>
                            <RichText value={g.measurement} />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-muted-foreground">{tr('Self:')}</span>
                            <span className="text-xs font-semibold">{GOAL_OPTIONS.find((o) => o.value === g.selfRating)?.label ?? '—'}</span>
                            <span className="mx-1 text-xs text-muted-foreground">·</span>
                            <span className="text-xs font-medium text-muted-foreground">{tr('Your option: *')}</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {GOAL_OPTIONS.map((o) => (
                              <button
                                key={o.value}
                                type="button"
                                title={o.description}
                                aria-pressed={managerGoalRatings[g.id] === o.value}
                                onClick={() => setManagerGoalRatings((m) => ({ ...m, [g.id]: o.value }))}
                                className={cn(
                                  'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                                  managerGoalRatings[g.id] === o.value
                                    ? 'border-brand-700 bg-brand-700 text-white'
                                    : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
                                )}
                              >
                                {o.label} · {o.short}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 space-y-2">
                      <Label className="text-sm">{tr('Overall rating *')}</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {GOAL_OPTIONS.map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            title={o.description}
                            aria-pressed={overallRating === o.value}
                            onClick={() => setOverallRating(o.value)}
                            className={cn(
                              'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                              overallRating === o.value
                                ? 'border-brand-700 bg-brand-700 text-white'
                                : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
                            )}
                          >
                            {o.label} · {o.short}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {tr('Option 1 note: if very few or no goals were met, a Performance Improvement Plan (PIP) is strongly advised.')}
                      </p>
                    </div>

                    <div className="mt-4 space-y-2">
                      <Label htmlFor="managerSummary" className="text-sm">
                        {tr('Manager summary comment')}
                      </Label>
                      <RichTextEditor
                        id="managerSummary"
                        value={managerSummary}
                        onChange={setManagerSummary}
                        rows={3}
                        placeholder={tr('Summarize the employee’s performance this period.')}
                      />
                    </div>

                    <div className="mt-3 space-y-2">
                      <Label htmlFor="managerSignature" className="text-sm">
                        {tr('Immediate supervisor — type your full name to sign *')}
                      </Label>
                      <input
                        id="managerSignature"
                        value={managerSignature}
                        onChange={(e) => setManagerSignature(e.target.value)}
                        placeholder={tr('Your full name')}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </ScrollArea>

        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {allRated ? tr('All 27 items rated') : tr('Rate every item to submit')}
              {isSupervisor ? (goalsRated && overallRating != null ? tr(' · manager sections complete') : tr(' · manager sections pending')) : ''}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {tr('Cancel')}
              </Button>
              <Button onClick={submit} disabled={!canSubmit || submitting}>
                {submitting ? tr('Submitting…') : tr('Submit review')}
              </Button>
            </div>
          </div>
        )}
        {readOnly && (
          <div className="flex items-center justify-end">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {tr('Review recorded — thank you')}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
