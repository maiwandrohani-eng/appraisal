'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, Lock, Pencil, Plus, Send, Target, Trash2, Undo2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import type { PlannedGoal } from '@/lib/constants'
import { CycleBadge, EmptyState, GoalPlanBadge, Initials, type CycleDTO, type EmployeeDTO } from './shared'
import { tr, trPeriod, localizedMap } from '@/lib/i18n'
import { plainLength, plainSnippet } from '@/lib/rich-text'

type Plan = {
  id: string
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'RETURNED'
  goals: PlannedGoal[]
  supervisorComment: string | null
  decidedByName: string | null
  submittedAt: string | null
  decidedAt: string | null
  checkIns: CheckIn[]
}
type CheckIn = { id: string; authorRole: string; authorName: string; progress: Record<string, string>; comment: string | null; createdAt: string }

const PROGRESS: Record<string, { label: string; cls: string }> = localizedMap({
  ON_TRACK: { label: 'On track', cls: 'bg-emerald-100 text-emerald-800' },
  AT_RISK: { label: 'At risk', cls: 'bg-amber-100 text-amber-800' },
  OFF_TRACK: { label: 'Off track', cls: 'bg-red-100 text-red-800' },
  DONE: { label: 'Done', cls: 'bg-sky-100 text-sky-800' },
}, ['label'])

type MineEntry = { cycle: CycleDTO; plan: Plan | null; appraisalStatus: string | null }
type TeamEntry = MineEntry & { employee: { id: string; fullName: string; position: string }; hasPrivateDraftGoals?: boolean }
type GoalPlansData = { supervisorName: string | null; mine: MineEntry[]; team: TeamEntry[]; awaitingMyApproval: number }

const shortLabel = (c: CycleDTO) => trPeriod(c.label.split(' · ')[0])
const blankGoal = (): PlannedGoal => ({ id: `g${Date.now()}${Math.floor(Math.random() * 1000)}`, description: '', measurement: '' })

// ------------------------------------------------------------------
// Goals tab — plan goals and targets at the start of each half-year
// (January for H1; at the H1 appraisal for H2), submit them to the
// supervisor, and — as a supervisor — approve the team's plans.
// Approved goals are locked and assessed in that period's appraisal.
// ------------------------------------------------------------------
export function GoalPlanning({
  me,
  refreshKey,
  onPendingChange,
}: {
  me: EmployeeDTO
  refreshKey: number
  onPendingChange?: (count: number) => void
}) {
  const { toast } = useToast()
  const [data, setData] = useState<GoalPlansData | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await api<GoalPlansData>('/api/goal-plans')
        setData(res)
        onPendingChange?.(res.awaitingMyApproval)
      } catch (err) {
        toast({ title: tr('Could not load goal plans'), description: (err as Error).message, variant: 'destructive' })
      } finally {
        setLoading(false)
      }
    },
    [toast, onPendingChange]
  )

  useEffect(() => {
    load()
  }, [load, refreshKey, me.id])

  if (loading) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  if (!data) return null

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Target className="h-5 w-5 text-brand-700" />
          {tr('My goals and targets')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('Plan your goals at the start of each six-month period — in January for H1 (1 Jan – 30 Jun), and at the H1 appraisal for H2 (1 Jul – 31 Dec). Your supervisor')}{data.supervisorName ? `, ${data.supervisorName},` : ''} {tr('approves them; approved goals are locked and assessed in that period\'s appraisal.')}
        </p>
      </div>

      {data.mine.length === 0 ? (
        <EmptyState
          icon={<Target />}
          title={tr('Goal planning is not open')}
          description={tr('HR opens goal planning at the start of each period. You\'ll be able to plan your goals here then.')}
        />
      ) : (
        data.mine.map((entry) => <MyPlanCard key={entry.cycle.id} entry={entry} onChanged={() => load(true)} />)
      )}

      {data.team.length > 0 && (
        <div className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Users className="h-5 w-5 text-brand-700" />
              {tr('My team\'s goal plans')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr('Approve your direct reports\' goals, or return them with a comment so they can revise and resubmit.')}
            </p>
          </div>
          {data.team.map((entry) => (
            <TeamPlanCard key={`${entry.cycle.id}-${entry.employee.id}`} entry={entry} onChanged={() => load(true)} />
          ))}
        </div>
      )}
    </div>
  )
}

function GoalList({ goals, renderGoal }: { goals: PlannedGoal[]; renderGoal?: (g: PlannedGoal, i: number) => ReactNode }) {
  return (
    <ol className="space-y-2">
      {goals.map((g, i) => (
        <li key={g.id} className="rounded-lg border p-3 text-sm">
          {renderGoal?.(g, i) ?? <GoalBody goal={g} index={i} />}
        </li>
      ))}
    </ol>
  )
}

function GoalBody({ goal, index, actions }: { goal: PlannedGoal; index: number; actions?: ReactNode }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{tr('Goal {x}.', { x: index + 1 })}</p>
        {actions && <div className="-mt-1 -me-1 flex shrink-0 gap-1">{actions}</div>}
      </div>
      <RichText value={goal.description} className="mt-0.5" />
      <div className="mt-2 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">{tr('Measured by:')}</p>
        <RichText value={goal.measurement} />
      </div>
    </>
  )
}

function MyPlanCard({ entry, onChanged }: { entry: MineEntry; onChanged: () => void }) {
  const { toast } = useToast()
  const { cycle, plan } = entry
  const locked = entry.appraisalStatus != null && entry.appraisalStatus !== 'DRAFT'
  const editable = !locked && (!plan || plan.status === 'DRAFT' || plan.status === 'RETURNED')
  const supervisorGoals = (plan?.goals ?? []).filter((g) => g.addedBy === 'SUPERVISOR')
  const [goals, setGoals] = useState<PlannedGoal[]>(plan && plan.goals.some((g) => g.addedBy !== 'SUPERVISOR')
    ? plan.goals.filter((g) => g.addedBy !== 'SUPERVISOR')
    : [blankGoal()])
  const [busy, setBusy] = useState(false)

  const valid = goals.length > 0 && goals.every((g) => plainLength(g.description) >= 10 && plainLength(g.measurement) >= 5)

  async function save(submit: boolean) {
    setBusy(true)
    try {
      await api('/api/goal-plans', { method: 'POST', body: JSON.stringify({ cycleId: cycle.id, goals, submit }) })
      toast({ title: submit ? tr('Goals submitted to your supervisor') : tr('Draft saved') })
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not save your goals'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-bold">{trPeriod(cycle.label)}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <CycleBadge status={cycle.status} />
              <GoalPlanBadge status={plan?.status ?? null} />
            </div>
          </div>
        </div>

        {plan?.status === 'RETURNED' && plan.supervisorComment && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <p className="font-semibold">{tr('Returned by')} {plan.decidedByName ?? tr('your supervisor')} {tr('on {decidedAt}', { decidedAt: formatDate(plan.decidedAt) })}</p>
            <RichText value={plan.supervisorComment} className="mt-0.5" />
          </div>
        )}

        {plan?.status === 'APPROVED' && (
          <>
            <p className="flex items-center gap-1.5 text-sm text-emerald-800">
              <Lock className="h-4 w-4" />
              {tr('Approved by')} {plan.decidedByName ?? tr('your supervisor')} {tr('on {decidedAt} — locked. These goals are assessed in your {shortLabel} appraisal.', { decidedAt: formatDate(plan.decidedAt), shortLabel: shortLabel(cycle) })}
            </p>
            {plan.supervisorComment && (
              <div className="text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{tr('Supervisor note:')}</p>
                <RichText value={plan.supervisorComment} />
              </div>
            )}
            <GoalList goals={plan.goals} />
            <CheckIns plan={plan} canPost={cycle.status !== 'CLOSED' && !locked} role="EMPLOYEE" onChanged={onChanged} />
          </>
        )}

        {plan?.status === 'SUBMITTED' && (
          <>
            <p className="text-sm text-muted-foreground">{tr('Submitted {submittedAt} — waiting for your supervisor to approve.', { submittedAt: formatDate(plan.submittedAt) })}</p>
            <GoalList goals={plan.goals} />
          </>
        )}

        {editable && (
          <>
            {supervisorGoals.length > 0 && (
              <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
                <p className="text-sm font-semibold text-sky-950">{tr('Goals set by your supervisor (locked)')}</p>
                <GoalList goals={supervisorGoals} />
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              {tr('Set the key accomplishments expected for {shortLabel} and how each will be measured (deadlines, financial results, project deliverables…).', { shortLabel: shortLabel(cycle) })}
            </p>
            <div className="grid gap-3">
              {goals.map((g, i) => (
                <div key={g.id} className="rounded-xl border p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{tr('Goal {x}', { x: i + 1 })}</p>
                    {goals.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-muted-foreground"
                        onClick={() => setGoals((gs) => gs.filter((x) => x.id !== g.id))}
                      >
                        <Trash2 className="me-1 h-3.5 w-3.5" /> {tr('Remove')}
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">{tr('Description of goal *')}</Label>
                      <RichTextEditor
                        value={g.description}
                        onChange={(v) => setGoals((gs) => gs.map((x) => (x.id === g.id ? { ...x, description: v } : x)))}
                        rows={3}
                        placeholder={tr('The results you plan to achieve and how they link to organizational priorities')}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">{tr('Criteria for measurement *')}</Label>
                      <RichTextEditor
                        value={g.measurement}
                        rows={2}
                        onChange={(v) => setGoals((gs) => gs.map((x) => (x.id === g.id ? { ...x, measurement: v } : x)))}
                        placeholder={tr('Deadlines, financial results, project deliverables…')}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {goals.length < 10 ? (
                <Button type="button" variant="outline" onClick={() => setGoals((gs) => [...gs, blankGoal()])}>
                  <Plus className="me-1 h-4 w-4" /> {tr('Add another goal')}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="outline" disabled={busy} onClick={() => save(false)}>
                  {tr('Save draft')}
                </Button>
                <Button disabled={busy || !valid} onClick={() => save(true)}>
                  <Send className="me-1.5 h-4 w-4" /> {tr('Submit for approval')}
                </Button>
              </div>
            </div>
          </>
        )}

        {locked && plan?.status !== 'APPROVED' && (
          <p className="text-sm text-muted-foreground">{tr('Your appraisal for this period is already submitted.')}</p>
        )}
      </CardContent>
    </Card>
  )
}

function TeamPlanCard({ entry, onChanged }: { entry: TeamEntry; onChanged: () => void }) {
  const { toast } = useToast()
  const { cycle, plan, employee } = entry
  const [comment, setComment] = useState('')
  const [description, setDescription] = useState('')
  const [measurement, setMeasurement] = useState('')
  const [editing, setEditing] = useState<{ id: string; description: string; measurement: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const awaiting = plan?.status === 'SUBMITTED'
  const canAdd = plan?.status !== 'APPROVED' && (entry.appraisalStatus == null || entry.appraisalStatus === 'DRAFT')
  const canDirectApprove = plan?.status === 'DRAFT' && !entry.hasPrivateDraftGoals && plan.goals.length > 0 && plan.goals.every((goal) => goal.addedBy === 'SUPERVISOR')

  async function editGoal(action: 'add' | 'remove' | 'edit', goalId?: string) {
    setBusy(true)
    try {
      const fields = action === 'edit' && editing ? { description: editing.description, measurement: editing.measurement } : { description, measurement }
      await api('/api/goal-plans/team', { method: 'POST', body: JSON.stringify({
        employeeId: employee.id, cycleId: cycle.id, action, goalId, ...fields,
      }) })
      toast({ title: action === 'add' ? tr('Goal added to {fullName}\'s plan', { fullName: employee.fullName }) : action === 'edit' ? tr('Goal updated') : tr('Goal removed') })
      if (action === 'edit') setEditing(null)
      else if (action === 'add') {
        setDescription('')
        setMeasurement('')
      }
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not update the goal plan'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function decide(action: 'approve' | 'return') {
    setBusy(true)
    try {
      await api(`/api/goal-plans/${plan!.id}`, { method: 'POST', body: JSON.stringify({ action, comment }) })
      toast({ title: action === 'approve' ? tr('{fullName}\'s goals approved', { fullName: employee.fullName }) : tr('Goals returned to {fullName}', { fullName: employee.fullName }) })
      setComment('')
      onChanged()
    } catch (err) {
      toast({ title: tr('Action failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className={awaiting ? 'border-amber-300' : undefined}>
      <CardContent className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Initials name={employee.fullName} size="sm" />
            <div>
              <p className="text-sm font-semibold">{employee.fullName}</p>
              <p className="text-xs text-muted-foreground">
                {employee.position} · {shortLabel(cycle)}
              </p>
            </div>
          </div>
          <GoalPlanBadge status={plan?.status ?? null} />
        </div>

        {plan && plan.goals.length > 0 && (
          <div className="space-y-2">
            <GoalList
              goals={plan.goals}
              renderGoal={(goal, i) => {
                const mine = canAdd && goal.addedBy === 'SUPERVISOR'
                if (mine && editing?.id === goal.id) {
                  return (
                    <div className="space-y-2">
                      <p className="font-semibold">{tr('Goal {x}.', { x: i + 1 })}</p>
                      <Label className="text-xs">{tr('Description of goal *')}</Label>
                      <RichTextEditor value={editing.description} onChange={(v) => setEditing((e) => (e ? { ...e, description: v } : e))} rows={3} />
                      <Label className="text-xs">{tr('Criteria for measurement *')}</Label>
                      <RichTextEditor value={editing.measurement} onChange={(v) => setEditing((e) => (e ? { ...e, measurement: v } : e))} rows={2} />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(null)}>
                          {tr('Cancel')}
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy || plainLength(editing.description) < 10 || plainLength(editing.measurement) < 5}
                          onClick={() => editGoal('edit', goal.id)}
                        >
                          {tr('Save changes')}
                        </Button>
                      </div>
                    </div>
                  )
                }
                return (
                  <GoalBody
                    goal={goal}
                    index={i}
                    actions={
                      mine ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-muted-foreground"
                            disabled={busy || editing != null}
                            onClick={() => setEditing({ id: goal.id, description: goal.description, measurement: goal.measurement })}
                          >
                            <Pencil className="me-1 h-3.5 w-3.5" /> {tr('Edit')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-muted-foreground hover:text-destructive"
                            disabled={busy || editing != null}
                            onClick={() => editGoal('remove', goal.id)}
                          >
                            <Trash2 className="me-1 h-3.5 w-3.5" /> {tr('Remove')}
                          </Button>
                        </>
                      ) : undefined
                    }
                  />
                )
              }}
            />
          </div>
        )}
        {canAdd && (
          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <p className="text-sm font-semibold">{tr('Add a goal for {fullName}', { fullName: employee.fullName })}</p>
            <RichTextEditor value={description} onChange={setDescription} rows={3} placeholder={tr('Goal description (at least 10 characters)')} />
            <RichTextEditor value={measurement} onChange={setMeasurement} rows={2} placeholder={tr('How it will be measured (at least 5 characters)')} />
            <div className="flex justify-end">
              <Button size="sm" variant="outline" disabled={busy || plainLength(description) < 10 || plainLength(measurement) < 5 || (plan?.goals.length ?? 0) >= 10} onClick={() => editGoal('add')}>
                <Plus className="me-1 h-4 w-4" /> {tr('Add goal')}
              </Button>
            </div>
          </div>
        )}
        {plan?.status === 'APPROVED' && <CheckIns plan={plan} canPost={cycle.status !== 'CLOSED'} role="SUPERVISOR" onChanged={onChanged} />}
        {plan?.status === 'RETURNED' && plan.supervisorComment && (
          <div className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground">{tr('Your comment:')}</p>
            <RichText value={plan.supervisorComment} />
          </div>
        )}
        {(!plan || plan.status === 'DRAFT') && (
          <p className="text-xs text-muted-foreground">{tr('Not submitted yet.')}</p>
        )}
        {entry.hasPrivateDraftGoals && (
          <p className="text-xs text-muted-foreground">
            {tr('{fullName} has saved personal goals that are still private. They can submit the plan for your review.', { fullName: employee.fullName })}
          </p>
        )}

        {(awaiting || canDirectApprove) && (
          <div className="space-y-2 rounded-lg bg-muted/40 p-3">
            <Label htmlFor={`c-${plan?.id ?? employee.id}`} className="text-xs">
              {tr('Comment (required when returning)')}
            </Label>
            <RichTextEditor
              id={`c-${plan?.id ?? employee.id}`}
              rows={2}
              value={comment}
              onChange={setComment}
              placeholder={tr('e.g. Make goal 2 measurable — add a target number and a deadline.')}
            />
            <div className="flex justify-end gap-2">
              {awaiting && (
                <Button size="sm" variant="outline" disabled={busy || plainLength(comment) === 0} onClick={() => decide('return')}>
                  <Undo2 className="me-1.5 h-3.5 w-3.5" /> {tr('Return for changes')}
                </Button>
              )}
              <Button size="sm" disabled={busy} onClick={() => decide('approve')}>
                <CheckCircle2 className="me-1.5 h-3.5 w-3.5" /> {tr('Approve goals')}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// Mid-period progress updates on an approved plan (employee or supervisor).
function CheckIns({ plan, canPost, role, onChanged }: { plan: Plan; canPost: boolean; role: 'EMPLOYEE' | 'SUPERVISOR'; onChanged: () => void }) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState<Record<string, string>>({})
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const goalNo = (id: string) => plan.goals.findIndex((g) => g.id === id) + 1

  async function post() {
    setBusy(true)
    try {
      await api(`/api/goal-plans/${plan.id}/check-ins`, { method: 'POST', body: JSON.stringify({ progress, comment }) })
      toast({ title: tr('Check-in posted') })
      setOpen(false)
      setProgress({})
      setComment('')
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not post the check-in'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{tr('Progress check-ins')}</p>
        {canPost && !open && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            {role === 'EMPLOYEE' ? tr('Add progress update') : tr('Add supervisor check-in')}
          </Button>
        )}
      </div>
      {open && (
        <div className="space-y-2 rounded-lg bg-muted/40 p-3">
          {plan.goals.map((g, i) => (
            <div key={g.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                <span className="font-medium">{tr('Goal {x}.', { x: i + 1 })}</span> {plainSnippet(g.description, 160)}
              </span>
              <div className="flex flex-wrap gap-1">
                {Object.entries(PROGRESS).map(([k, v]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={progress[g.id] === k}
                    onClick={() => setProgress((p) => ({ ...p, [g.id]: k }))}
                    className={`rounded-full border px-2 py-0.5 text-xs ${progress[g.id] === k ? v.cls + ' border-transparent font-semibold' : 'bg-card text-muted-foreground'}`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <RichTextEditor rows={2} value={comment} onChange={setComment} placeholder={tr('What has happened so far? Any support needed?')} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              {tr('Cancel')}
            </Button>
            <Button size="sm" onClick={post} disabled={busy || (plainLength(comment) === 0 && Object.keys(progress).length === 0)}>
              {tr('Post')}
            </Button>
          </div>
        </div>
      )}
      {plan.checkIns.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr('No check-ins yet — a short update halfway through the period keeps the final assessment fair.')}</p>
      ) : (
        <ol className="space-y-2">
          {plan.checkIns.map((c) => (
            <li key={c.id} className="rounded-lg border p-2.5 text-sm">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{c.authorName}</span> ({c.authorRole === 'EMPLOYEE' ? tr('employee') : tr('supervisor')}) ·{' '}
                {formatDate(c.createdAt)}
              </p>
              {Object.keys(c.progress).length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(c.progress).map(([goalId, st]) => (
                    <span key={goalId} className={`rounded-full px-2 py-0.5 text-xs ${PROGRESS[st]?.cls ?? ''}`}>
                      {tr('Goal {goalNo}: {x}', { goalNo: goalNo(goalId), x: PROGRESS[st]?.label ?? st })}
                    </span>
                  ))}
                </div>
              )}
              {c.comment && <RichText value={c.comment} className="mt-1" />}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
