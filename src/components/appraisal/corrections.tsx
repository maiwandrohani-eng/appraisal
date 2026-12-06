'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Eraser, RotateCcw, Search, Trash2, Undo2, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { EmptyState, GoalPlanBadge, Initials, RelationshipBadge, StatusBadge } from './shared'
import { tr, trPeriod } from '@/lib/i18n'

type Review = { id: string; relationship: string; status: string; reviewerName: string }
type AppraisalRow = {
  id: string
  employee: { id: string; fullName: string; position: string; department: string }
  isMine: boolean
  status: string
  submittedAt: string | null
  completedAt: string | null
  signoffStarted: boolean
  raiseDecided: boolean
  reviews: Review[]
}
type PlanRow = {
  id: string
  employee: { id: string; fullName: string; position: string }
  isMine: boolean
  status: string
  goals: number
  appraisalSubmitted: boolean
}
type Data = { periods: { label: string; status: string }[]; period: string; appraisals: AppraisalRow[]; goalPlans: PlanRow[] }
type Pending = {
  target: 'appraisal' | 'goal-plan'
  action: string
  id: string
  reviewId?: string
  title: string
  description: string
  danger?: boolean
}

const ROLE = (r: string) => (r === 'SUPERVISOR' ? 'supervisor' : r === 'PEER' ? 'colleague' : 'upward')

// HR / administrator tools to fix mistakes: send an appraisal back, reopen a
// review, restart the sign-off, delete; reopen or delete a goal plan.
export function Corrections({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast()
  const [data, setData] = useState<Data | null>(null)
  const [period, setPeriod] = useState<string>('')
  const [q, setQ] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    async (p?: string) => {
      try {
        const res = await api<Data>(`/api/admin/corrections${p ? `?period=${encodeURIComponent(p)}` : ''}`)
        setData(res)
        setPeriod(res.period)
      } catch (err) {
        toast({ title: tr('Could not load'), description: (err as Error).message, variant: 'destructive' })
      }
    },
    [toast]
  )
  useEffect(() => {
    load()
  }, [load, refreshKey])

  const match = useCallback((name: string) => name.toLowerCase().includes(q.trim().toLowerCase()), [q])
  const appraisals = useMemo(() => (data?.appraisals ?? []).filter((a) => match(a.employee.fullName)), [data, match])
  const plans = useMemo(() => (data?.goalPlans ?? []).filter((p) => match(p.employee.fullName)), [data, match])

  async function run() {
    if (!pending) return
    setBusy(true)
    try {
      await api('/api/admin/corrections', {
        method: 'POST',
        body: JSON.stringify({ target: pending.target, action: pending.action, id: pending.id, reviewId: pending.reviewId, reason }),
      })
      toast({ title: tr('Done'), description: tr('The people affected were notified, and it was recorded in the audit log.') })
      setPending(null)
      setReason('')
      await load(period)
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not complete'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Wrench className="h-5 w-5 text-brand-700" />
          {tr('Corrections')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('Fix mistakes: send an appraisal back to the employee, reopen a review, restart the sign-off, or delete it so the employee starts over. Every action needs a reason, notifies the people affected and is kept in the audit log.')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={period} onValueChange={(v) => load(v)}>
          <SelectTrigger className="w-full sm:w-80" aria-label={tr('Period')}>
            <SelectValue placeholder={tr('Period')} />
          </SelectTrigger>
          <SelectContent>
            {data.periods.map((p) => (
              <SelectItem key={p.label} value={p.label}>
                {trPeriod(p.label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative w-full sm:w-64">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" placeholder={tr('Search by name…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <Card>
        <CardContent className="space-y-3 p-5">
          <h3 className="font-semibold">{tr('Appraisals')}</h3>
          {appraisals.length === 0 ? (
            <EmptyState icon={<Wrench />} title={tr('No appraisals')} description={tr('Nobody has started an appraisal in this period yet.')} />
          ) : (
            <ul className="divide-y rounded-lg border">
              {appraisals.map((a) => (
                <li key={a.id} className="space-y-2 px-3 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Initials name={a.employee.fullName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{a.employee.fullName}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.employee.position} · {a.employee.department}
                        {a.submittedAt ? tr(' · submitted {submittedAt}', { submittedAt: formatDate(a.submittedAt) }) : ''}
                        {a.raiseDecided ? tr(' · raise decided') : ''}
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                    {a.isMine ? (
                      <span className="text-xs text-muted-foreground">{tr('Your own — another HR member or the admin can correct it')}</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {a.status !== 'DRAFT' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setPending({
                                target: 'appraisal',
                                action: 'return-to-employee',
                                id: a.id,
                                title: tr('Send {fullName}\'s self-assessment back?', { fullName: a.employee.fullName }),
                                description:
                                  tr('It returns to draft so the employee can correct and resubmit it. Their answers are kept. All reviews (including completed ones), the result, sign-off and raise decision are cleared.'),
                              })
                            }
                          >
                            <Undo2 className="me-1 h-3.5 w-3.5" /> {tr('Send back to employee')}
                          </Button>
                        )}
                        {a.signoffStarted && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setPending({
                                target: 'appraisal',
                                action: 'reset-signoff',
                                id: a.id,
                                title: tr('Restart {fullName}\'s discussion and sign-off?', { fullName: a.employee.fullName }),
                                description: tr('The discussion notes, development plan, acknowledgement and next-level sign-off are cleared. Scores stay.'),
                              })
                            }
                          >
                            <Eraser className="me-1 h-3.5 w-3.5" /> {tr('Restart sign-off')}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-700 hover:text-red-800"
                          onClick={() =>
                            setPending({
                              target: 'appraisal',
                              action: 'delete',
                              id: a.id,
                              danger: true,
                              title: tr('Delete {fullName}\'s appraisal?', { fullName: a.employee.fullName }),
                              description: tr('The appraisal and all its reviews are permanently removed. The employee can start again from scratch.'),
                            })
                          }
                        >
                          <Trash2 className="me-1 h-3.5 w-3.5" /> {tr('Delete')}
                        </Button>
                      </div>
                    )}
                  </div>
                  {a.reviews.length > 0 && (
                    <div className="flex flex-wrap gap-2 ps-11">
                      {a.reviews.map((r) => (
                        <span key={r.id} className="flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs">
                          <RelationshipBadge relationship={r.relationship} />
                          {r.reviewerName} · {r.status === 'COMPLETED' ? tr('Completed') : r.status === 'SKIPPED' ? tr('Skipped') : tr('Pending')}
                          {r.status === 'COMPLETED' && !a.isMine && (
                            <button
                              type="button"
                              className="ms-1 inline-flex items-center gap-0.5 font-medium text-brand-700 hover:underline"
                              onClick={() =>
                                setPending({
                                  target: 'appraisal',
                                  action: 'reopen-review',
                                  id: a.id,
                                  reviewId: r.id,
                                  title: tr('Reopen {reviewerName}\'s {ROLE} review?', { reviewerName: r.reviewerName, ROLE: ROLE(r.relationship) }),
                                  description: tr('{reviewerName} can correct and resubmit it (their previous answers are kept as a starting point). The result, sign-off and raise decision are cleared until it is resubmitted.', { reviewerName: r.reviewerName }),
                                })
                              }
                            >
                              <RotateCcw className="h-3 w-3" /> {tr('Reopen')}
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-5">
          <h3 className="font-semibold">{tr('Goal plans')}</h3>
          {plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr('No goal plans in this period.')}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {plans.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <Initials name={p.employee.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{p.employee.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.goals === 1 ? tr('{position} · 1 goal', { position: p.employee.position }) : tr('{position} · {goals} goals', { position: p.employee.position, goals: p.goals })}
                      {p.appraisalSubmitted ? tr(' · appraisal already submitted (send it back first to change goals)') : ''}
                    </p>
                  </div>
                  <GoalPlanBadge status={p.status} />
                  {!p.isMine && !p.appraisalSubmitted && (
                    <div className="flex gap-1.5">
                      {p.status !== 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPending({
                              target: 'goal-plan',
                              action: 'reopen',
                              id: p.id,
                              title: tr('Reopen {fullName}\'s goal plan?', { fullName: p.employee.fullName }),
                              description: tr('It returns to draft so the goals can be corrected and submitted for approval again.'),
                            })
                          }
                        >
                          <Undo2 className="me-1 h-3.5 w-3.5" /> {tr('Reopen')}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-red-700 hover:text-red-800"
                        onClick={() =>
                          setPending({
                            target: 'goal-plan',
                            action: 'delete',
                            id: p.id,
                            danger: true,
                            title: tr('Delete {fullName}\'s goal plan?', { fullName: p.employee.fullName }),
                            description: tr('The plan and its check-ins are permanently removed. The employee plans their goals again.'),
                          })
                        }
                      >
                        <Trash2 className="me-1 h-3.5 w-3.5" /> {tr('Delete')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="sm:max-w-md">
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle>{pending.title}</DialogTitle>
                <DialogDescription>{pending.description}</DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="corr-reason">{tr('Reason *')}</Label>
                <Textarea
                  id="corr-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tr('e.g. Wrong supervisor selected; employee rated the wrong section')}
                />
                <p className="text-xs text-muted-foreground">{tr('The employee sees this reason in their notification.')}</p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>
                  {tr('Cancel')}
                </Button>
                <Button variant={pending.danger ? 'destructive' : 'default'} onClick={run} disabled={busy || reason.trim().length < 5}>
                  {tr('Confirm')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
