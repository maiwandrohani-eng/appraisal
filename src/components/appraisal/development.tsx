'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Lightbulb,
  Link2,
  MessageSquareText,
  Pencil,
  Plus,
  Rocket,
  Sprout,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { plainLength } from '@/lib/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { cn } from '@/lib/utils'
import { EmptyState, Initials, type EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'
import { DevPlanTable, type DevAction } from './signoffs'
import { tr, trPeriod, localizedMap } from '@/lib/i18n'

type Resource = { label: string; url: string }
type Item = {
  id: string
  title: string
  category: string
  description: string
  resources: Resource[]
  audience: string
  department: string | null
  dueDate: string | null
  required: boolean
  createdByName: string
  createdAt: string
}
type Assignment = {
  id: string
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'
  employeeNote: string | null
  evidenceUrl: string | null
  startedAt: string | null
  completedAt: string | null
  item: Item
}

export const CATEGORY: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }> = localizedMap({
  CAPACITY: { label: 'Capacity development', icon: Sprout, cls: 'bg-emerald-100 text-emerald-800' },
  SKILL: { label: 'Skills building', icon: Lightbulb, cls: 'bg-amber-100 text-amber-800' },
  CAREER: { label: 'Career building', icon: Rocket, cls: 'bg-sky-100 text-sky-800' },
  TRAINING: { label: 'Training', icon: GraduationCap, cls: 'bg-brand-100 text-brand-800' },
  FEEDBACK: { label: 'Feedback from HR', icon: MessageSquareText, cls: 'bg-stone-200 text-stone-800' },
}, ['label'])
const STATUS: Record<string, { label: string; cls: string }> = localizedMap({
  NOT_STARTED: { label: 'Not started', cls: 'bg-muted text-muted-foreground' },
  IN_PROGRESS: { label: 'In progress', cls: 'bg-amber-100 text-amber-800' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
}, ['label'])
const isOverdue = (a: { status: string; item: { dueDate: string | null } }) =>
  a.status !== 'COMPLETED' && !!a.item.dueDate && new Date(a.item.dueDate) < new Date()

function CategoryBadge({ category }: { category: string }) {
  const c = CATEGORY[category] ?? CATEGORY.CAPACITY
  const Icon = c.icon
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', c.cls)}>
      <Icon className="h-3 w-3" /> {trPeriod(c.label)}
    </span>
  )
}

function Resources({ resources }: { resources: Resource[] }) {
  if (!resources.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {resources.map((r, i) => (
        <li key={i}>
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
          >
            <ExternalLink className="h-3 w-3" /> {r.label}
          </a>
        </li>
      ))}
    </ul>
  )
}

// ------------------------------------------------------------------
// My development — everything assigned to me, my agreed development
// plan, and (for supervisors) my team's progress.
// ------------------------------------------------------------------
export function MyDevelopment({ me, refreshKey }: { me: EmployeeDTO; refreshKey: number }) {
  const { toast } = useToast()
  const [data, setData] = useState<{
    assignments: Assignment[]
    plans: { period: string; careerGoals: string | null; developmentNeeds: string | null; actions: DevAction[]; agreedAt: string }[]
    team: { employee: { id: string; fullName: string; position: string }; total: number; completed: number; overdue: number; items: { title: string; status: string; dueDate: string | null; required: boolean }[] }[]
  } | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await api('/api/development'))
    } catch (err) {
      toast({ title: tr('Could not load your development'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])
  useEffect(() => {
    load()
  }, [load, refreshKey, me.id])

  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  const tasks = data.assignments.filter((a) => a.item.category !== 'FEEDBACK')
  const feedback = data.assignments.filter((a) => a.item.category === 'FEEDBACK')
  const open = tasks.filter((a) => a.status !== 'COMPLETED')
  const done = tasks.filter((a) => a.status === 'COMPLETED')

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Sprout className="h-5 w-5 text-brand-700" />
          {tr('My development')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('Capacity development, skills and career building, trainings and feedback from HR — plus the development plan agreed at your appraisal.')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [tr('To do'), open.length],
          [tr('Overdue'), open.filter(isOverdue).length],
          [tr('Completed'), done.length],
          [tr('Feedback'), feedback.length],
        ].map(([label, value]) => (
          <Card key={String(label)} className={cn(label === 'Overdue' && Number(value) > 0 && 'border-red-300 bg-red-50/50')}>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="text-xl font-bold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="todo" className="gap-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="todo">{tr('To do ({open})', { open: open.length })}</TabsTrigger>
          <TabsTrigger value="feedback">{tr('Feedback ({feedback})', { feedback: feedback.length })}</TabsTrigger>
          <TabsTrigger value="plan">{tr('My development plan')}</TabsTrigger>
          <TabsTrigger value="done">{tr('Completed ({done})', { done: done.length })}</TabsTrigger>
          {data.team.length > 0 && <TabsTrigger value="team">{tr('My team')}</TabsTrigger>}
        </TabsList>

        <TabsContent value="todo" className="space-y-3">
          {open.length === 0 ? (
            <EmptyState icon={<CheckCircle2 />} title={tr('Nothing to do right now')} description={tr('New programs and tasks from HR appear here.')} />
          ) : (
            open.map((a) => <AssignmentCard key={a.id} a={a} onSaved={load} />)
          )}
        </TabsContent>
        <TabsContent value="feedback" className="space-y-3">
          {feedback.length === 0 ? (
            <EmptyState icon={<MessageSquareText />} title={tr('No feedback yet')} description={tr('Notes and guidance HR records for you appear here.')} />
          ) : (
            feedback.map((a) => <AssignmentCard key={a.id} a={a} onSaved={load} />)
          )}
        </TabsContent>
        <TabsContent value="plan" className="space-y-3">
          {data.plans.length === 0 ? (
            <EmptyState
              icon={<Briefcase />}
              title={tr('No agreed plan yet')}
              description={tr('After your appraisal discussion, the development actions you agree with your supervisor appear here.')}
            />
          ) : (
            data.plans.map((p) => (
              <Card key={p.period}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{trPeriod(p.period)}</p>
                    <span className="text-xs text-muted-foreground">{tr('Agreed {agreedAt}', { agreedAt: formatDate(p.agreedAt) })}</span>
                  </div>
                  {(p.careerGoals || p.developmentNeeds) && (
                    <div className="grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Career goals')}</span>
                        {p.careerGoals ? <RichText value={p.careerGoals} /> : '—'}
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Development needs')}</span>
                        {p.developmentNeeds ? <RichText value={p.developmentNeeds} /> : '—'}
                      </div>
                    </div>
                  )}
                  <DevPlanTable plan={p.actions} />
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
        <TabsContent value="done" className="space-y-3">
          {done.length === 0 ? (
            <EmptyState icon={<GraduationCap />} title={tr('Nothing completed yet')} description={tr('Completed items are kept here as your record.')} />
          ) : (
            done.map((a) => <AssignmentCard key={a.id} a={a} onSaved={load} />)
          )}
        </TabsContent>
        {data.team.length > 0 && (
          <TabsContent value="team" className="space-y-3">
            {data.team.map((t) => (
              <Card key={t.employee.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Initials name={t.employee.fullName} size="sm" />
                      <div>
                        <p className="text-sm font-semibold">{t.employee.fullName}</p>
                        <p className="text-xs text-muted-foreground">{t.employee.position}</p>
                      </div>
                    </div>
                    <p className="text-sm">
                      <span className="font-semibold">{t.completed}</span>{tr('/{total} completed', { total: t.total })}
                      {t.overdue > 0 && <span className="ms-2 font-medium text-red-600">{tr('{overdue} overdue', { overdue: t.overdue })}</span>}
                    </p>
                  </div>
                  {t.items.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                      {t.items.map((i, k) => (
                        <li key={k} className={cn('rounded-full px-2 py-0.5 text-xs', STATUS[i.status]?.cls)}>
                          {i.required ? '★ ' : ''}
                          {i.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

function AssignmentCard({ a, onSaved }: { a: Assignment; onSaved: () => void }) {
  const { toast } = useToast()
  const [note, setNote] = useState(a.employeeNote ?? '')
  const [evidence, setEvidence] = useState(a.evidenceUrl ?? '')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const isFeedback = a.item.category === 'FEEDBACK'
  const overdue = isOverdue(a)

  async function update(status: string) {
    setBusy(true)
    try {
      await api('/api/development/progress', { method: 'POST', body: JSON.stringify({ assignmentId: a.id, status, note, evidenceUrl: evidence }) })
      toast({ title: status === 'COMPLETED' ? (isFeedback ? tr('Marked as read') : tr('Marked as completed')) : tr('Progress saved') })
      setEditing(false)
      onSaved()
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className={cn(overdue && 'border-red-300', a.item.required && a.status !== 'COMPLETED' && !overdue && 'border-amber-300')}>
      <CardContent className="space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <p className="font-semibold">{a.item.title}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <CategoryBadge category={a.item.category} />
              {a.item.required && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">{tr('Required')}</span>}
              {!isFeedback && <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[a.status].cls)}>{STATUS[a.status].label}</span>}
              {a.item.audience === 'ALL' && <span className="text-xs text-muted-foreground">{tr('· for all staff')}</span>}
              {a.item.audience === 'DEPARTMENT' && <span className="text-xs text-muted-foreground">{tr('· for {department}', { department: a.item.department })}</span>}
            </div>
          </div>
          <div className="text-end text-xs text-muted-foreground">
            {a.item.dueDate && (
              <p className={cn(overdue && 'font-semibold text-red-600')}>
                {overdue ? tr('Overdue — was due ') : tr('Due ')}
                {formatDate(a.item.dueDate)}
              </p>
            )}
            <p>
              {tr('From {createdByName} · {createdAt}', { createdByName: a.item.createdByName, createdAt: formatDate(a.item.createdAt) })}
            </p>
          </div>
        </div>
        <RichText value={a.item.description} className="text-sm" />
        <Resources resources={a.item.resources} />

        {isFeedback ? (
          a.status === 'COMPLETED' ? (
            <p className="text-xs text-muted-foreground">{tr('Read {completedAt}', { completedAt: formatDate(a.completedAt) })}</p>
          ) : (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => update('COMPLETED')} disabled={busy}>
                <CheckCircle2 className="me-1.5 h-4 w-4" /> {tr('Mark as read')}
              </Button>
            </div>
          )
        ) : (
          <>
            {(a.employeeNote || a.evidenceUrl) && !editing && (
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                {a.employeeNote && <RichText value={a.employeeNote} />}
                {a.evidenceUrl && (
                  <a href={a.evidenceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                    <Link2 className="h-3 w-3" /> {tr('Evidence')}
                  </a>
                )}
                {a.completedAt && <p className="mt-1 text-xs text-muted-foreground">{tr('Completed {completedAt}', { completedAt: formatDate(a.completedAt) })}</p>}
              </div>
            )}
            {editing && (
              <div className="grid gap-2 rounded-lg bg-muted/40 p-3">
                <Label htmlFor={`note-${a.id}`} className="text-xs">{tr('What did you do? (optional)')}</Label>
                <RichTextEditor id={`note-${a.id}`} rows={2} value={note} onChange={setNote} className="bg-background" />
                <Label htmlFor={`ev-${a.id}`} className="text-xs">{tr('Evidence link (certificate, document…) — optional')}</Label>
                <Input id={`ev-${a.id}`} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="https://…" />
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {!editing && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                  <Pencil className="me-1.5 h-3.5 w-3.5" /> {a.employeeNote || a.evidenceUrl ? tr('Edit note') : tr('Add note / evidence')}
                </Button>
              )}
              {editing && (
                <Button size="sm" variant="outline" onClick={() => update(a.status)} disabled={busy}>
                  {tr('Save note')}
                </Button>
              )}
              {a.status === 'NOT_STARTED' && (
                <Button size="sm" variant="outline" onClick={() => update('IN_PROGRESS')} disabled={busy}>
                  {tr('Start')}
                </Button>
              )}
              {a.status !== 'COMPLETED' ? (
                <Button size="sm" onClick={() => update('COMPLETED')} disabled={busy}>
                  <CheckCircle2 className="me-1.5 h-4 w-4" /> {tr('Mark as completed')}
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => update('IN_PROGRESS')} disabled={busy}>
                  {tr('Reopen')}
                </Button>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ------------------------------------------------------------------
// Development programs — HR and administrators publish items to all
// staff, a department or specific employees and follow progress.
// ------------------------------------------------------------------
type ManagedItem = Item & {
  status: 'ACTIVE' | 'ARCHIVED'
  stats: { total: number; completed: number; inProgress: number; overdue: number }
  assignees: {
    assignmentId: string
    employee: { id: string; fullName: string; position: string; department: string }
    status: string
    employeeNote: string | null
    evidenceUrl: string | null
    completedAt: string | null
  }[]
}
type Form = {
  id?: string
  title: string
  category: string
  description: string
  resources: Resource[]
  audience: 'ALL' | 'DEPARTMENT' | 'EMPLOYEES'
  department: string
  employeeIds: string[]
  dueDate: string
  required: boolean
}
const emptyForm = (): Form => ({
  title: '',
  category: 'CAPACITY',
  description: '',
  resources: [],
  audience: 'ALL',
  department: '',
  employeeIds: [],
  dueDate: '',
  required: false,
})

export function DevelopmentManage({ directory, refreshKey }: { directory: EmployeeDTO[]; refreshKey: number }) {
  const { toast } = useToast()
  const [items, setItems] = useState<ManagedItem[] | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [detail, setDetail] = useState<ManagedItem | null>(null)
  const [filter, setFilter] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE')
  const [busy, setBusy] = useState(false)
  const departments = [...new Set(directory.map((e) => e.department))].sort((a, b) => a.localeCompare(b))
  const [pick, setPick] = useState('')
  const [resLabel, setResLabel] = useState('')
  const [resUrl, setResUrl] = useState('')

  const people = useMemo(() => directory.filter((e) => e.active !== false), [directory])
  const load = useCallback(async () => {
    try {
      setItems((await api<{ items: ManagedItem[] }>('/api/development/manage')).items)
    } catch (err) {
      toast({ title: tr('Could not load'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])
  useEffect(() => {
    load()
  }, [load, refreshKey])

  function edit(i: ManagedItem) {
    setForm({
      id: i.id,
      title: i.title,
      category: i.category,
      description: i.description,
      resources: i.resources,
      audience: i.audience as Form['audience'],
      department: i.department ?? '',
      employeeIds: i.audience === 'EMPLOYEES' ? i.assignees.map((a) => a.employee.id) : [],
      dueDate: i.dueDate ? new Date(i.dueDate).toISOString().slice(0, 10) : '',
      required: i.required,
    })
  }

  async function save() {
    if (!form) return
    setBusy(true)
    try {
      const res = await api<{ assigned?: number; added?: number; removed?: number }>('/api/development/manage', {
        method: form.id ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      })
      toast({
        title: form.id ? tr('Updated') : tr('Published'),
        description: form.id ? tr('{x} added · {x2} removed', { x: res.added ?? 0, x2: res.removed ?? 0 }) : tr('Sent to {assigned} employee(s), who were notified.', { assigned: res.assigned }),
      })
      setForm(null)
      load()
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(i: ManagedItem, status: 'ACTIVE' | 'ARCHIVED') {
    await api('/api/development/manage', { method: 'PATCH', body: JSON.stringify({ id: i.id, status }) }).catch(() => undefined)
    load()
  }
  async function remove(i: ManagedItem) {
    if (!window.confirm(tr('Delete “{title}” and everyone\'s progress on it? This cannot be undone. Archiving keeps the record instead.', { title: i.title }))) return
    await api(`/api/development/manage?id=${i.id}`, { method: 'DELETE' }).catch(() => undefined)
    setDetail(null)
    load()
  }

  if (!items) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  const shown = items.filter((i) => i.status === filter)
  const valid =
    !!form &&
    form.title.trim().length >= 3 &&
    plainLength(form.description) >= 10 &&
    (form.audience !== 'DEPARTMENT' || !!form.department) &&
    (form.audience !== 'EMPLOYEES' || form.employeeIds.length > 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <GraduationCap className="h-5 w-5 text-brand-700" />
            {tr('Development programs')}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {tr('Publish capacity development, skills and career building, trainings or feedback — to all staff, one department, or specific employees with instructions on what to do. Each person tracks their progress in My development.')}
          </p>
        </div>
        <Button onClick={() => setForm(emptyForm())}>
          <Plus className="me-1.5 h-4 w-4" /> {tr('New item')}
        </Button>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={filter === 'ACTIVE' ? 'default' : 'outline'} onClick={() => setFilter('ACTIVE')}>
          {tr('Active ({length})', { length: items.filter((i) => i.status === 'ACTIVE').length })}
        </Button>
        <Button size="sm" variant={filter === 'ARCHIVED' ? 'default' : 'outline'} onClick={() => setFilter('ARCHIVED')}>
          {tr('Archived ({length})', { length: items.filter((i) => i.status === 'ARCHIVED').length })}
        </Button>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<GraduationCap />}
          title={filter === 'ACTIVE' ? tr('Nothing published yet') : tr('Nothing archived')}
          description={tr('Use “New item” to publish a program to everyone or assign something to one person.')}
        />
      ) : (
        <div className="grid gap-3">
          {shown.map((i) => {
            const pct = i.stats.total ? Math.round((i.stats.completed / i.stats.total) * 100) : 0
            return (
              <Card key={i.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="font-semibold">{i.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <CategoryBadge category={i.category} />
                        {i.required && <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-800">{tr('Required')}</span>}
                        <span>
                          · {i.audience === 'ALL' ? tr('All staff') : i.audience === 'DEPARTMENT' ? i.department : tr('{total} employee(s)', { total: i.stats.total })}
                        </span>
                        {i.dueDate && <span>{tr('· due {dueDate}', { dueDate: formatDate(i.dueDate) })}</span>}
                        <span>{tr('· by {createdByName}', { createdByName: i.createdByName })}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => setDetail(i)}>
                        <Users className="me-1 h-3.5 w-3.5" /> {tr('Progress')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => edit(i)} aria-label={tr('Edit')}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {i.status === 'ACTIVE' ? (
                        <Button size="sm" variant="ghost" onClick={() => setStatus(i, 'ARCHIVED')} aria-label={tr('Archive')} title={tr('Archive (hide from staff, keep record)')}>
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setStatus(i, 'ACTIVE')} aria-label={tr('Restore')} title={tr('Restore')}>
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="text-red-700" onClick={() => remove(i)} aria-label={tr('Delete')}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {i.category !== 'FEEDBACK' && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                        <span>
                          {tr('{completed}/{total} completed · {inProgress} in progress', { completed: i.stats.completed, total: i.stats.total, inProgress: i.stats.inProgress })}
                        </span>
                        {i.stats.overdue > 0 && <span className="font-medium text-red-600">{tr('{overdue} overdue', { overdue: i.stats.overdue })}</span>}
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-brand-700" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                  {i.category === 'FEEDBACK' && (
                    <p className="text-xs text-muted-foreground">
                      {tr('Read by {completed}/{total}', { completed: i.stats.completed, total: i.stats.total })}
                    </p>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Create / edit */}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          {form && (
            <>
              <DialogHeader>
                <DialogTitle>{form.id ? tr('Edit item') : tr('New development item')}</DialogTitle>
                <DialogDescription>{tr('Staff are notified when something is assigned to them.')}</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
                  <div className="space-y-1.5">
                    <Label htmlFor="dev-title">{tr('Title *')}</Label>
                    <Input id="dev-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={tr('e.g. Safeguarding refresher')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{tr('Type *')}</Label>
                    <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(CATEGORY).map(([k, v]) => (
                          <SelectItem key={k} value={k}>
                            {v.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dev-desc">{form.category === 'FEEDBACK' ? tr('Feedback *') : tr('Instructions — what to do and how *')}</Label>
                  <RichTextEditor
                    id="dev-desc"
                    rows={5}
                    value={form.description}
                    onChange={(v) => setForm((f) => (f ? { ...f, description: v } : f))}
                    placeholder={
                      form.category === 'FEEDBACK'
                        ? tr('Your feedback and any guidance for the employee.')
                        : tr('e.g. Complete the 3 online modules, then share your certificate as evidence. Ask your supervisor for 2 hours of work time.')
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label>{tr('Resources (links)')}</Label>
                  {form.resources.map((r, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="flex-1 truncate">
                        {r.label} <span className="text-xs text-muted-foreground">{r.url}</span>
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, resources: form.resources.filter((_, j) => j !== i) })} aria-label={tr('Remove link')}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  {form.resources.length < 10 && (
                    <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
                      <Input value={resLabel} onChange={(e) => setResLabel(e.target.value)} placeholder={tr('Label (e.g. Course page)')} />
                      <Input value={resUrl} onChange={(e) => setResUrl(e.target.value)} placeholder="https://…" />
                      <Button
                        variant="outline"
                        disabled={!/^https?:\/\/\S+$/i.test(resUrl.trim())}
                        onClick={() => {
                          setForm({ ...form, resources: [...form.resources, { label: resLabel.trim() || resUrl.trim(), url: resUrl.trim() }] })
                          setResLabel('')
                          setResUrl('')
                        }}
                      >
                        {tr('Add link')}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>{tr('Who is it for? *')}</Label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['ALL', 'All staff'],
                        ['DEPARTMENT', 'A department'],
                        ['EMPLOYEES', 'Specific employees'],
                      ] as const
                    ).map(([k, label]) => (
                      <Button key={k} type="button" size="sm" variant={form.audience === k ? 'default' : 'outline'} onClick={() => setForm({ ...form, audience: k })}>
                        {label}
                      </Button>
                    ))}
                  </div>
                  {form.audience === 'ALL' && <p className="text-xs text-muted-foreground">{tr('Everyone — including staff who join later.')}</p>}
                  {form.audience === 'DEPARTMENT' && (
                    <Select value={form.department} onValueChange={(v) => setForm({ ...form, department: v })}>
                      <SelectTrigger className="sm:w-72">
                        <SelectValue placeholder={tr('Choose the department')} />
                      </SelectTrigger>
                      <SelectContent>
                        {departments.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {form.audience === 'EMPLOYEES' && (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <PersonPicker
                            people={people.filter((p) => !form.employeeIds.includes(p.id))}
                            value={pick}
                            onChange={(id) => {
                              setForm({ ...form, employeeIds: [...form.employeeIds, id] })
                              setPick('')
                            }}
                            placeholder={tr('Add an employee…')}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {form.employeeIds.map((id) => {
                          const p = people.find((x) => x.id === id)
                          return (
                            <span key={id} className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-xs">
                              {p?.fullName ?? tr('Unknown')}
                              <button type="button" aria-label={tr('Remove')} onClick={() => setForm({ ...form, employeeIds: form.employeeIds.filter((x) => x !== id) })}>
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="dev-due">{tr('Due date (optional)')}</Label>
                    <Input id="dev-due" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
                  </div>
                  {form.category !== 'FEEDBACK' && (
                    <label className="flex items-center gap-2 self-end rounded-lg border px-3 py-2 text-sm">
                      <Checkbox checked={form.required} onCheckedChange={(v) => setForm({ ...form, required: v === true })} />
                      {tr('Required (shown as mandatory, with reminders before the due date)')}
                    </label>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>
                  {tr('Cancel')}
                </Button>
                <Button onClick={save} disabled={busy || !valid}>
                  {form.id ? tr('Save changes') : tr('Publish')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Progress per person */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>{detail.title}</DialogTitle>
                <DialogDescription>
                  {detail.stats.completed}/{detail.stats.total} {detail.category === 'FEEDBACK' ? 'read' : 'completed'}
                  {detail.dueDate ? tr(' · due {dueDate}', { dueDate: formatDate(detail.dueDate) }) : ''}
                </DialogDescription>
              </DialogHeader>
              <ul className="divide-y rounded-lg border">
                {detail.assignees.map((a) => (
                  <li key={a.assignmentId} className="space-y-1 px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Initials name={a.employee.fullName} size="sm" />
                        <div>
                          <p className="text-sm font-medium">{a.employee.fullName}</p>
                          <p className="text-xs text-muted-foreground">
                            {a.employee.position} · {a.employee.department}
                          </p>
                        </div>
                      </div>
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[a.status]?.cls)}>
                        {detail.category === 'FEEDBACK' ? (a.status === 'COMPLETED' ? tr('Read') : tr('Not read')) : STATUS[a.status]?.label}
                        {a.completedAt ? ` · ${formatDate(a.completedAt)}` : ''}
                      </span>
                    </div>
                    {(a.employeeNote || a.evidenceUrl) && (
                      <div className="ps-10 text-xs text-muted-foreground">
                        {a.employeeNote && <RichText value={a.employeeNote} />}
                        {a.evidenceUrl && (
                          <a href={a.evidenceUrl} target="_blank" rel="noopener noreferrer" className="ms-2 font-medium text-brand-700 hover:underline">
                            {tr('Evidence ↗')}
                          </a>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
