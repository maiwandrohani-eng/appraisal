'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, FileSignature, MessageSquare, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { plainLength } from '@/lib/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { goalOptionLabel } from '@/lib/constants'
import { EmptyState, Initials, type EmployeeDTO } from './shared'
import { tr, trPeriod, localizedRecord } from '@/lib/i18n'

export type DevAction = { area: string; action: string; support: string; targetDate: string }
type Item = {
  id: string
  period: string
  employee: { id: string; fullName: string; position: string }
  supervisorName: string | null
  finalScore: number | null
  overallRating: number | null
  completedAt: string | null
  careerGoals: string | null
  developmentNeeds: string | null
  developmentPlan: DevAction[]
  discussionHeldAt: string | null
  discussionNotes: string | null
  employeeResponse: string | null
  employeeFinalComment: string | null
  employeeAcknowledgedAt: string | null
  nextLevelApproverName: string | null
  nextLevelComment: string | null
  nextLevelApprovedAt: string | null
}

export const RESPONSE_LABEL: Record<string, string> = localizedRecord({ AGREE: 'Agrees', PARTLY: 'Partly agrees', DISAGREE: 'Disagrees' })
const short = (p: string) => trPeriod(p.split(' · ')[0])
const blank = (): DevAction => ({ area: '', action: '', support: '', targetDate: '' })

// Development plan as a compact table (shared with History / HR / self view).
export function DevPlanTable({ plan }: { plan: DevAction[] }) {
  if (plan.length === 0) return <p className="text-sm text-muted-foreground">{tr('No development actions recorded.')}</p>
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{tr('Area')}</th>
            <th className="px-3 py-2 text-start font-medium">{tr('Action')}</th>
            <th className="px-3 py-2 text-start font-medium">{tr('Support')}</th>
            <th className="px-3 py-2 text-start font-medium">{tr('By')}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {plan.map((d, i) => (
            <tr key={i}>
              <td className="px-3 py-2 font-medium">{d.area}</td>
              <td className="px-3 py-2">{d.action}</td>
              <td className="px-3 py-2 text-muted-foreground">{d.support || '—'}</td>
              <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{d.targetDate || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// The close-out steps as a small progress line.
export function CloseoutSteps({ a }: { a: Pick<Item, 'discussionHeldAt' | 'employeeAcknowledgedAt' | 'nextLevelApprovedAt'> }) {
  const steps = [
    { label: tr('Discussion'), done: !!a.discussionHeldAt, at: a.discussionHeldAt },
    { label: tr('Employee acknowledgement'), done: !!a.employeeAcknowledgedAt, at: a.employeeAcknowledgedAt },
    { label: tr('Next-level sign-off'), done: !!a.nextLevelApprovedAt, at: a.nextLevelApprovedAt },
  ]
  return (
    <ol className="flex flex-wrap gap-2 text-xs">
      {steps.map((s, i) => (
        <li
          key={s.label}
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${s.done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'text-muted-foreground'}`}
        >
          {s.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span className="font-semibold">{i + 1}</span>}
          {s.label}
          {s.at ? ` · ${formatDate(s.at)}` : ''}
        </li>
      ))}
    </ol>
  )
}

export function SignOffs({ me, refreshKey, onChanged }: { me: EmployeeDTO; refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast()
  const [data, setData] = useState<{ asSupervisor: Item[]; asNextLevel: Item[] } | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await api('/api/signoffs'))
    } catch (err) {
      toast({ title: tr('Could not load sign-offs'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load, refreshKey, me.id])

  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  const changed = () => {
    load()
    onChanged()
  }
  const todoSup = data.asSupervisor.filter((a) => !a.discussionHeldAt)
  const doneSup = data.asSupervisor.filter((a) => a.discussionHeldAt)
  const todoNext = data.asNextLevel.filter((a) => !a.nextLevelApprovedAt)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <FileSignature className="h-5 w-5 text-brand-700" />
          {tr('Appraisal sign-offs')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('After all reviews are in: the supervisor discusses the result with the employee and agrees development actions, the employee acknowledges, and the next-level supervisor signs off.')}
        </p>
      </div>

      {todoSup.length === 0 && todoNext.length === 0 && (
        <EmptyState icon={<FileSignature />} title={tr('Nothing to sign')} description={tr('Appraisals waiting for your discussion or sign-off appear here.')} />
      )}

      {todoSup.map((a) => (
        <DiscussionCard key={a.id} item={a} onDone={changed} />
      ))}
      {todoNext.map((a) => (
        <NextLevelCard key={a.id} item={a} onDone={changed} />
      ))}

      {doneSup.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">{tr('Discussions you recorded')}</h3>
          {doneSup.map((a) => (
            <Card key={a.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-2.5">
                  <Initials name={a.employee.fullName} size="sm" />
                  <div>
                    <p className="text-sm font-semibold">{a.employee.fullName}</p>
                    <p className="text-xs text-muted-foreground">{short(a.period)}</p>
                  </div>
                </div>
                <CloseoutSteps a={a} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function Header({ a }: { a: Item }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <Initials name={a.employee.fullName} />
        <div>
          <p className="font-semibold">{a.employee.fullName}</p>
          <p className="text-xs text-muted-foreground">
            {a.employee.position} · {trPeriod(a.period)}
          </p>
        </div>
      </div>
      <div className="text-end">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Final score')}</p>
        <p className="text-xl font-bold">{a.finalScore?.toFixed(2) ?? '—'}</p>
        {a.overallRating != null && <p className="text-xs text-muted-foreground">{goalOptionLabel(a.overallRating).split('—')[0]}</p>}
      </div>
    </div>
  )
}

function DiscussionCard({ item: a, onDone }: { item: Item; onDone: () => void }) {
  const { toast } = useToast()
  const [notes, setNotes] = useState('')
  const [plan, setPlan] = useState<DevAction[]>([blank()])
  const [busy, setBusy] = useState(false)
  const set = (i: number, k: keyof DevAction, v: string) => setPlan((p) => p.map((d, j) => (j === i ? { ...d, [k]: v } : d)))

  async function save() {
    setBusy(true)
    try {
      await api('/api/signoffs', {
        method: 'POST',
        body: JSON.stringify({ appraisalId: a.id, action: 'discussion', notes, developmentPlan: plan.filter((d) => d.area || d.action) }),
      })
      toast({ title: tr('Discussion recorded — {fullName} can now acknowledge', { fullName: a.employee.fullName }) })
      onDone()
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-amber-300">
      <CardContent className="space-y-4 p-5">
        <Header a={a} />
        <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800">
          <MessageSquare className="h-4 w-4" /> {tr('Step 1 — hold the appraisal discussion with {x} and record it', { x: a.employee.fullName.split(' ')[0] })}
        </p>
        {(a.careerGoals || a.developmentNeeds) && (
          <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Career goals (employee)')}</span>
              {a.careerGoals ? <RichText value={a.careerGoals} /> : '—'}
            </div>
            <div>
              <span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Development needs (employee)')}</span>
              {a.developmentNeeds ? <RichText value={a.developmentNeeds} /> : '—'}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`notes-${a.id}`}>{tr('Discussion summary *')}</Label>
          <RichTextEditor
            id={`notes-${a.id}`}
            rows={3}
            value={notes}
            onChange={setNotes}
            placeholder={tr('Key points discussed, strengths, what to improve, any concerns raised.')}
          />
        </div>
        <div className="space-y-2">
          <Label>{tr('Agreed development actions')}</Label>
          {plan.map((d, i) => (
            <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1.5fr_1fr_auto_auto]">
              <Input placeholder={tr('Area (e.g. Leadership)')} value={d.area} onChange={(e) => set(i, 'area', e.target.value)} />
              <Input placeholder={tr('Action (training, project, mentoring…)')} value={d.action} onChange={(e) => set(i, 'action', e.target.value)} />
              <Input placeholder={tr('Support from INARA')} value={d.support} onChange={(e) => set(i, 'support', e.target.value)} />
              <Input type="date" value={d.targetDate} onChange={(e) => set(i, 'targetDate', e.target.value)} aria-label={tr('Target date')} />
              <Button variant="ghost" size="sm" onClick={() => setPlan((p) => p.filter((_, j) => j !== i))} aria-label={tr('Remove action')} disabled={plan.length === 1}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {plan.length < 10 && (
            <Button variant="outline" size="sm" onClick={() => setPlan((p) => [...p, blank()])}>
              <Plus className="me-1 h-4 w-4" /> {tr('Add action')}
            </Button>
          )}
        </div>
        <div className="flex justify-end">
          <Button disabled={busy || plainLength(notes) < 10} onClick={save}>
            <CheckCircle2 className="me-1.5 h-4 w-4" /> {tr('Record discussion')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function NextLevelCard({ item: a, onDone }: { item: Item; onDone: () => void }) {
  const { toast } = useToast()
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  async function approve() {
    setBusy(true)
    try {
      await api('/api/signoffs', { method: 'POST', body: JSON.stringify({ appraisalId: a.id, action: 'approve', comment }) })
      toast({ title: tr('{fullName}\'s appraisal is signed off', { fullName: a.employee.fullName }) })
      onDone()
    } catch (err) {
      toast({ title: tr('Could not sign off'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-brand-300">
      <CardContent className="space-y-4 p-5">
        <Header a={a} />
        <p className="text-sm font-medium text-brand-800">{tr('Final step — next-level sign-off (supervisor: {x})', { x: a.supervisorName ?? '—' })}</p>
        <CloseoutSteps a={a} />
        <div className="grid gap-3 text-sm md:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Discussion summary')}</p>
            <RichText value={a.discussionNotes} />
          </div>
          <div className={`rounded-lg border p-3 ${a.employeeResponse && a.employeeResponse !== 'AGREE' ? 'border-amber-300 bg-amber-50' : ''}`}>
            <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
              {tr('Employee response — {x}', { x: RESPONSE_LABEL[a.employeeResponse ?? ''] ?? '—' })}
            </p>
            {a.employeeFinalComment ? <RichText value={a.employeeFinalComment} /> : <p>{tr('No comment.')}</p>}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">{tr('Development plan')}</p>
          <DevPlanTable plan={a.developmentPlan} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`nl-${a.id}`}>{tr('Comment (optional)')}</Label>
          <RichTextEditor id={`nl-${a.id}`} rows={2} value={comment} onChange={setComment} />
        </div>
        <div className="flex justify-end">
          <Button disabled={busy} onClick={approve}>
            <FileSignature className="me-1.5 h-4 w-4" /> {tr('Sign off')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
