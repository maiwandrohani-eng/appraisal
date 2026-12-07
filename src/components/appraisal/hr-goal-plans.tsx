'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ListChecks, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { plainLength } from '@/lib/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import type { PlannedGoal } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { CycleBadge, EmptyState, GoalPlanBadge, Initials, type CycleDTO } from './shared'
import { tr, trPeriod } from '@/lib/i18n'

type Row = {
  employee: { id: string; fullName: string; position: string; department: string }
  supervisorName: string | null
  supervisorActive: boolean
  isMe: boolean
  plan: { id: string; status: string; goals: PlannedGoal[]; submittedAt: string | null; decidedByName: string | null } | null
  overdue: boolean
}

// HR view of every goal plan in the open cycles. HR can approve or return a
// plan on behalf of a supervisor who is unavailable.
export function HRGoalPlans({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast()
  const [data, setData] = useState<{ cycle: CycleDTO; rows: Row[] }[] | null>(null)
  const [filter, setFilter] = useState<'ACTION' | 'ALL'>('ACTION')

  const load = useCallback(async () => {
    try {
      setData((await api<{ cycles: { cycle: CycleDTO; rows: Row[] }[] }>('/api/hr/goal-plans')).cycles)
    } catch (err) {
      toast({ title: tr('Could not load goal plans'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <ListChecks className="h-5 w-5 text-brand-700" />
            {tr('Goal plans')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr('Follow up on goal planning. If a supervisor is unavailable, HR can approve or return a plan on their behalf — it is recorded as decided by HR.')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={filter === 'ACTION' ? 'default' : 'outline'} onClick={() => setFilter('ACTION')}>
            {tr('Needs action')}
          </Button>
          <Button size="sm" variant={filter === 'ALL' ? 'default' : 'outline'} onClick={() => setFilter('ALL')}>
            {tr('Everyone')}
          </Button>
        </div>
      </div>

      {data.length === 0 && <EmptyState icon={<ListChecks />} title={tr('No goal planning open')} description={tr('Create a cycle to open goal planning.')} />}

      {data.map(({ cycle, rows }) => {
        const shown = filter === 'ALL' ? rows : rows.filter((r) => r.plan?.status !== 'APPROVED')
        const approved = rows.filter((r) => r.plan?.status === 'APPROVED').length
        return (
          <Card key={cycle.id}>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{trPeriod(cycle.label)}</p>
                  <p className="text-xs text-muted-foreground">
                    {tr('{approved}/{rows} approved', { approved: approved, rows: rows.length })}
                    {cycle.planningDeadline ? tr(' · deadline {planningDeadline}', { planningDeadline: formatDate(cycle.planningDeadline) }) : tr(' · no deadline set')}
                  </p>
                </div>
                <CycleBadge status={cycle.status} />
              </div>
              {shown.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tr('Everyone\'s goals are approved.')}</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {shown.map((r) => (
                    <PlanRow key={r.employee.id} row={r} onDone={() => { load(); onChanged() }} />
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function PlanRow({ row: r, onDone }: { row: Row; onDone: () => void }) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const canDecide = r.plan?.status === 'SUBMITTED' && !r.isMe

  async function decide(action: 'approve' | 'return') {
    setBusy(true)
    try {
      await api(`/api/goal-plans/${r.plan!.id}`, { method: 'POST', body: JSON.stringify({ action, comment }) })
      toast({ title: action === 'approve' ? tr('Approved {fullName}\'s goals on behalf of the supervisor', { fullName: r.employee.fullName }) : tr('Returned for changes') })
      onDone()
    } catch (err) {
      toast({ title: tr('Action failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <Initials name={r.employee.fullName} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{r.employee.fullName}</p>
          <p className="text-xs text-muted-foreground">
            {tr('{position} · supervisor {x}', { position: r.employee.position, x: r.supervisorName ?? '—' })}
            {!r.supervisorActive && r.supervisorName ? tr(' (has left)') : ''}
            {r.plan?.submittedAt ? tr(' · submitted {submittedAt}', { submittedAt: formatDate(r.plan.submittedAt) }) : ''}
          </p>
        </div>
        {r.overdue && <span className="text-xs font-medium text-red-600">{tr('Overdue')}</span>}
        <GoalPlanBadge status={r.plan?.status ?? null} />
        {canDecide && (
          <Button size="sm" variant="outline" onClick={() => setOpen((o) => !o)}>
            {tr('Review')}
          </Button>
        )}
      </div>
      {open && r.plan && (
        <div className="space-y-2 rounded-lg bg-muted/40 p-3">
          <ol className="space-y-2 text-sm">
            {r.plan.goals.map((g, i) => (
              <li key={g.id} className="rounded-lg border bg-card p-2.5">
                <p className="font-semibold">{tr('Goal {x}.', { x: i + 1 })}</p>
                <RichText value={g.description} />
                <div className="mt-1.5 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">{tr('Measured by:')}</p>
                  <RichText value={g.measurement} />
                </div>
              </li>
            ))}
          </ol>
          <RichTextEditor rows={2} value={comment} onChange={setComment} className="bg-background" placeholder={tr('Comment (required when returning)')} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={busy || plainLength(comment) === 0} onClick={() => decide('return')}>
              <Undo2 className="me-1.5 h-3.5 w-3.5" /> {tr('Return')}
            </Button>
            <Button size="sm" disabled={busy} onClick={() => decide('approve')} className={cn()}>
              <CheckCircle2 className="me-1.5 h-3.5 w-3.5" /> {tr('Approve on behalf of supervisor')}
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}
