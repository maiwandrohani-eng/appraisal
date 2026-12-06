'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, CalendarRange, Lock, Plus, RotateCcw, Unlock } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { CycleBadge, type CycleDTO } from './shared'
import { tr, trPeriod, localizedMap } from '@/lib/i18n'

type CycleRow = CycleDTO & { appraisals: number; plansApproved: number; plansAwaiting: number }
type Action = 'open-appraisal' | 'close' | 'reopen'

const ACTION_TEXT: Record<Action, { button: string; title: string; body: string }> = localizedMap({
  'open-appraisal': {
    button: 'Open appraisal',
    title: 'Open the appraisal?',
    body: 'Employees can then complete and submit their 360° self-assessment for this period, assessing their approved goals. Opening an H1 appraisal also opens H2 goal planning, so employees plan the next six months at the same time.',
  },
  close: {
    button: 'Close',
    title: 'Close this appraisal?',
    body: 'Employees who have not submitted can no longer submit. Appraisals already in 360° review continue until every reviewer is done. You can reopen it later to extend.',
  },
  reopen: {
    button: 'Reopen',
    title: 'Reopen this appraisal?',
    body: 'Employees who have not submitted yet can submit again. Only one appraisal can be open at a time.',
  },
}, ['button', 'title', 'body'])

// ------------------------------------------------------------------
// HR control of the half-year appraisal cycles:
// goal planning → appraisal open → closed.
// ------------------------------------------------------------------
export function CyclesPanel({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useToast()
  const [cycles, setCycles] = useState<CycleRow[] | null>(null)
  const [employees, setEmployees] = useState(0)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<{ cycle: CycleRow; action: Action } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(String(thisYear + (new Date().getMonth() >= 10 ? 1 : 0)))
  const [half, setHalf] = useState('1')

  const load = useCallback(async () => {
    try {
      const res = await api<{ cycles: CycleRow[]; employees: number }>('/api/cycles')
      setCycles(res.cycles)
      setEmployees(res.employees)
    } catch (err) {
      toast({ title: tr('Could not load appraisal cycles'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  async function run(request: Promise<{ nextPlanningOpened?: string | null }>, title: string) {
    setBusy(true)
    try {
      const res = await request
      toast({ title, description: res.nextPlanningOpened ? tr('Goal planning opened for {nextPlanningOpened}.', { nextPlanningOpened: res.nextPlanningOpened }) : undefined })
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: tr('Action failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  const create = () =>
    run(
      api('/api/cycles', { method: 'POST', body: JSON.stringify({ year: Number(year), half: Number(half) }) }),
      tr('H{half} {year} created — goal planning is open', { half: half, year: year })
    )

  const act = (cycle: CycleRow, action: Action) =>
    run(
      api('/api/cycles', { method: 'PATCH', body: JSON.stringify({ id: cycle.id, action }) }),
      `${trPeriod(cycle.label.split(' · ')[0])}: ${action === 'close' ? tr('appraisal closed') : tr('appraisal open')}`
    )

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-bold">
              <CalendarRange className="h-4 w-4 text-brand-700" />
              {tr('Appraisal cycles')}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {tr('Two per year — H1 (1 Jan – 30 Jun) and H2 (1 Jul – 31 Dec). Create a cycle in January to open goal planning; open its appraisal at the end of the period.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={half} onValueChange={setHalf}>
              <SelectTrigger className="h-9 w-[84px]" aria-label={tr('Half')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">{tr('H1')}</SelectItem>
                <SelectItem value="2">{tr('H2')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="h-9 w-[96px]" aria-label={tr('Year')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={create} disabled={busy}>
              <Plus className="me-1 h-4 w-4" /> {tr('Create cycle')}
            </Button>
          </div>
        </div>

        {cycles && cycles.length === 0 && <p className="text-sm text-muted-foreground">{tr('No cycles yet — create the first one.')}</p>}
        <ul className="divide-y rounded-lg border">
          {(cycles ?? []).map((c) => (
            <li key={c.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{trPeriod(c.label)}</p>
                <p className="text-xs text-muted-foreground">
                  {tr('Goals approved {plansApproved}/{employees}', { plansApproved: c.plansApproved, employees: employees })}
                  {c.plansAwaiting > 0 ? tr(' · {plansAwaiting} awaiting supervisor', { plansAwaiting: c.plansAwaiting }) : ''} · {c.appraisals === 1 ? tr('1 appraisal started') : tr('{n} appraisals started', { n: c.appraisals })}
                </p>
                {c.status !== 'CLOSED' && (
                  <p className="text-xs text-muted-foreground">
                    {tr('Deadlines — goals {planningDeadline} · self-assessment {selfAssessmentDeadline} · reviews{x}{reviewDeadline}', { planningDeadline: formatDate(c.planningDeadline), selfAssessmentDeadline: formatDate(c.selfAssessmentDeadline), x: ' ', reviewDeadline: formatDate(c.reviewDeadline) })}
                  </p>
                )}
              </div>
              {c.status !== 'CLOSED' && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(editing === c.id ? null : c.id)}>
                  <CalendarClock className="me-1.5 h-3.5 w-3.5" /> {tr('Deadlines')}
                </Button>
              )}
              <CycleBadge status={c.status} />
              {c.status === 'PLANNING' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setPending({ cycle: c, action: 'open-appraisal' })}>
                  <Unlock className="me-1.5 h-3.5 w-3.5" /> {tr('Open appraisal')}
                </Button>
              )}
              {c.status === 'APPRAISAL' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => setPending({ cycle: c, action: 'close' })}>
                  <Lock className="me-1.5 h-3.5 w-3.5" /> {tr('Close')}
                </Button>
              )}
              {c.status === 'CLOSED' && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending({ cycle: c, action: 'reopen' })}>
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" /> {tr('Reopen')}
                </Button>
              )}
              </div>
              {editing === c.id && (
                <DeadlineEditor
                  cycle={c}
                  onSaved={() => {
                    setEditing(null)
                    load()
                    onChanged?.()
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </CardContent>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {ACTION_TEXT[pending.action].title} — {trPeriod(pending.cycle.label.split(' · ')[0])}
                </AlertDialogTitle>
                <AlertDialogDescription>{ACTION_TEXT[pending.action].body}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>{tr('Cancel')}</AlertDialogCancel>
                <AlertDialogAction
                  disabled={busy}
                  onClick={(e) => {
                    e.preventDefault()
                    act(pending.cycle, pending.action)
                  }}
                >
                  {ACTION_TEXT[pending.action].button}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

const toInput = (d: string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : '')

function DeadlineEditor({ cycle, onSaved }: { cycle: CycleRow; onSaved: () => void }) {
  const { toast } = useToast()
  const [planning, setPlanning] = useState(toInput(cycle.planningDeadline))
  const [self, setSelf] = useState(toInput(cycle.selfAssessmentDeadline))
  const [review, setReview] = useState(toInput(cycle.reviewDeadline))
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      await api('/api/cycles', {
        method: 'PATCH',
        body: JSON.stringify({ id: cycle.id, action: 'deadlines', planningDeadline: planning, selfAssessmentDeadline: self, reviewDeadline: review }),
      })
      toast({ title: tr('Deadlines saved'), description: tr('Reminders go out 3 days before each deadline and weekly while overdue.') })
      onSaved()
    } catch (err) {
      toast({ title: tr('Could not save deadlines'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="date" value={value} onChange={(e) => set(e.target.value)} />
    </div>
  )
  return (
    <div className="mt-2 grid gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
      {field(`pl-${cycle.id}`, tr('Goal plans approved by'), planning, setPlanning)}
      {field(`sa-${cycle.id}`, tr('Self-assessments by'), self, setSelf)}
      {field(`rv-${cycle.id}`, tr('360° reviews by'), review, setReview)}
      <Button size="sm" onClick={save} disabled={busy}>{tr('Save')}</Button>
    </div>
  )
}
