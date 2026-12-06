'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BadgeCheck,
  Building2,
  Copy,
  Download,
  FileUp,
  KeyRound,
  Loader2,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
  UserCheck,
  UserRoundPlus,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { api, apiDownload } from '@/lib/client'
import { cn } from '@/lib/utils'
import { Initials, type EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'
import { DirectoryImportDialog } from './directory-import'
import { tr, trMessage, localizedMap } from '@/lib/i18n'

// ============================================================
// Employee Directory — managed by HR and Admin. HR imports or adds
// employees; every employee then activates their own account by
// finding their name on the sign-in screen. Includes the CSV
// export ("export employees from the employee directory"), CSV
// import, password reset and profile editing.
// ============================================================

type DirectoryEmployee = EmployeeDTO & {
  hasAccount?: boolean
  appraisalStatus?: string
  salary?: number | null
  topLevel?: boolean
}

const APPRAISAL_LABELS: Record<string, { label: string; cls: string }> = localizedMap({
  NOT_STARTED: { label: 'Not started', cls: 'bg-stone-100 text-stone-600' },
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700' },
  SUBMITTED: { label: 'In 360° review', cls: 'bg-amber-100 text-amber-800' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
}, ['label'])

const emptyForm = {
  id: '',
  fullName: '',
  email: '',
  position: '',
  department: '',
  phone: '',
  hireDate: '',
  supervisorId: '',
  isHR: false,
  salary: '',
  topLevel: false,
}

export function EmployeeDirectory({
  sessionRole,
  selfEmployeeId,
  refreshKey,
  onChanged,
}: {
  sessionRole: 'EMPLOYEE' | 'HR' | 'ADMIN'
  selfEmployeeId: string | null
  refreshKey: number
  onChanged?: () => void
}) {
  const { toast } = useToast()
  const [employees, setEmployees] = useState<DirectoryEmployee[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [deptFilter, setDeptFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'LEFT' | 'ALL'>('ACTIVE')
  const [supervisorFilter, setSupervisorFilter] = useState<string>('ALL') // ALL | NONE | employee id
  const [wholeTeam, setWholeTeam] = useState(false)
  const [accountFilter, setAccountFilter] = useState<'ALL' | 'ACTIVATED' | 'NOT_ACTIVATED'>('ALL')
  const [appraisalFilter, setAppraisalFilter] = useState<string>('ALL')
  const [hrFilter, setHrFilter] = useState<'ALL' | 'HR' | 'NOT_HR'>('ALL')
  const [confirmLeave, setConfirmLeave] = useState<DirectoryEmployee | null>(null)
  const [leftAt, setLeftAt] = useState(new Date().toISOString().slice(0, 10))
  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })
  const [saving, setSaving] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<DirectoryEmployee | null>(null)
  const [resetCredential, setResetCredential] = useState<{ name: string; email: string; password: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api<{ employees: DirectoryEmployee[] }>('/api/employees')
      setEmployees(res.employees)
    } catch (err) {
      toast({ title: tr('Could not load the directory'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  // everyone who reports to the chosen supervisor, directly or through others
  const teamOf = useMemo(() => {
    if (supervisorFilter === 'ALL' || supervisorFilter === 'NONE') return null
    const ids = new Set<string>()
    const queue = [supervisorFilter]
    while (queue.length) {
      const boss = queue.shift()!
      for (const e of employees) if (e.supervisorId === boss && !ids.has(e.id)) {
        ids.add(e.id)
        queue.push(e.id)
      }
    }
    return ids
  }, [employees, supervisorFilter])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return employees.filter((e) => {
      if (statusFilter === 'ACTIVE' && e.active === false) return false
      if (statusFilter === 'LEFT' && e.active !== false) return false
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false
      if (supervisorFilter === 'NONE' && e.supervisorId) return false
      if (supervisorFilter !== 'ALL' && supervisorFilter !== 'NONE') {
        if (wholeTeam ? !teamOf?.has(e.id) : e.supervisorId !== supervisorFilter) return false
      }
      if (accountFilter === 'ACTIVATED' && !e.hasAccount) return false
      if (accountFilter === 'NOT_ACTIVATED' && e.hasAccount) return false
      if (appraisalFilter !== 'ALL' && (e.appraisalStatus ?? 'NOT_STARTED') !== appraisalFilter) return false
      if (hrFilter === 'HR' && !e.isHR) return false
      if (hrFilter === 'NOT_HR' && e.isHR) return false
      if (!q) return true
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q) ||
        (e.phone ?? '').replace(/\s/g, '').includes(q.replace(/\s/g, ''))
      )
    })
  }, [employees, query, statusFilter, deptFilter, supervisorFilter, wholeTeam, teamOf, accountFilter, appraisalFilter, hrFilter])

  // people who have at least one direct report, for the supervisor filter
  const supervisors = useMemo(() => {
    const counts = new Map<string, number>()
    for (const e of employees) if (e.supervisorId && e.active !== false) counts.set(e.supervisorId, (counts.get(e.supervisorId) ?? 0) + 1)
    return employees
      .filter((e) => counts.has(e.id))
      .map((e) => ({ id: e.id, name: e.fullName, reports: counts.get(e.id)! }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [employees])

  const filtersOn =
    query.trim() !== '' || statusFilter !== 'ACTIVE' || deptFilter !== 'ALL' || supervisorFilter !== 'ALL' || accountFilter !== 'ALL' || appraisalFilter !== 'ALL' || hrFilter !== 'ALL'
  function clearFilters() {
    setQuery('')
    setStatusFilter('ACTIVE')
    setDeptFilter('ALL')
    setSupervisorFilter('ALL')
    setWholeTeam(false)
    setAccountFilter('ALL')
    setAppraisalFilter('ALL')
    setHrFilter('ALL')
  }

  const stats = useMemo(() => {
    const current = employees.filter((e) => e.active !== false)
    const activated = current.filter((e) => e.hasAccount).length
    const inReview = current.filter((e) => e.appraisalStatus === 'SUBMITTED').length
    const completed = current.filter((e) => e.appraisalStatus === 'COMPLETED').length
    return { total: current.length, activated, inReview, completed }
  }, [employees])

  const departments = useMemo(() => Array.from(new Set(employees.map((e) => e.department))).sort(), [employees])

  function openAdd() {
    setForm({ ...emptyForm })
    setEditOpen(true)
  }

  function openEdit(e: DirectoryEmployee) {
    setForm({
      id: e.id,
      fullName: e.fullName,
      email: e.email,
      position: e.position,
      department: e.department,
      phone: e.phone ?? '',
      hireDate: e.hireDate ? new Date(e.hireDate).toISOString().slice(0, 10) : '',
      supervisorId: e.supervisorId ?? '',
      isHR: e.isHR,
      salary: e.salary != null ? String(e.salary) : '',
      topLevel: !!e.topLevel,
    })
    setEditOpen(true)
  }

  async function saveEmployee() {
    setSaving(true)
    try {
      if (form.id) {
        await api('/api/employees', { method: 'PATCH', body: JSON.stringify(form) })
        toast({ title: tr('Employee updated'), description: tr('{fullName}\'s profile has been saved.', { fullName: form.fullName }) })
      } else {
        await api('/api/employees', { method: 'POST', body: JSON.stringify(form) })
        toast({
          title: tr('Employee added to the directory'),
          description: tr('{fullName} can now activate their account by searching their name on the sign-in screen.', { fullName: form.fullName }),
        })
      }
      setEditOpen(false)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: tr('Could not save the employee'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  async function setActive(e: DirectoryEmployee, active: boolean) {
    try {
      const res = await api<{ followUp: string[] }>('/api/employees/status', {
        method: 'POST',
        body: JSON.stringify({ id: e.id, active, leftAt }),
      })
      toast({
        title: active ? `${e.fullName} reactivated` : tr('{fullName} marked as left', { fullName: e.fullName }),
        description: !active && res.followUp.length ? tr('Follow up: {followUp}.', { followUp: res.followUp.map(trMessage).join('; ') }) : undefined,
      })
      setConfirmLeave(null)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: tr('Could not update'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  async function resetPassword(e: DirectoryEmployee) {
    try {
      const res = await api<{ email: string; temporaryPassword: string }>('/api/employees/reset-password', {
        method: 'POST',
        body: JSON.stringify({ employeeId: e.id }),
      })
      setResetCredential({ name: e.fullName, email: res.email, password: res.temporaryPassword })
    } catch (err) {
      toast({ title: tr('Could not reset the password'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  async function deleteEmployee() {
    if (!confirmDelete) return
    try {
      await api(`/api/employees?id=${confirmDelete.id}`, { method: 'DELETE' })
      toast({ title: tr('Employee removed'), description: tr('{fullName} was removed from the directory.', { fullName: confirmDelete.fullName }) })
      setConfirmDelete(null)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: tr('Could not remove the employee'), description: (err as Error).message, variant: 'destructive' })
      setConfirmDelete(null)
    }
  }

  async function exportCsv() {
    try {
      await apiDownload('/api/employees/export', 'inara-employee-directory.csv')
      toast({ title: tr('Export ready'), description: tr('The employee directory was downloaded as a CSV file.') })
    } catch (err) {
      toast({ title: tr('Export failed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const formValid =
    form.fullName.trim().length >= 2 &&
    /.+@.+\..+/.test(form.email) &&
    form.position.trim().length >= 2 &&
    !!form.department &&
    (form.topLevel || !!form.supervisorId)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Users className="h-5 w-5 text-brand-700" />
            {tr('Employee Directory')}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {tr('Add or import employees, keep their reporting lines current, and export the directory as CSV. New employees activate their own account by finding their name on the sign-in screen — then they complete their appraisal.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <Download className="me-1.5 h-4 w-4" /> {tr('Export CSV')}
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <FileUp className="me-1.5 h-4 w-4" /> {tr('Import CSV')}
          </Button>
          <Button onClick={openAdd}>
            <UserRoundPlus className="me-1.5 h-4 w-4" /> {tr('Add employee')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: tr('In directory'), value: stats.total, icon: <Users className="h-4 w-4" /> },
          { label: tr('Accounts activated'), value: stats.activated, icon: <BadgeCheck className="h-4 w-4" /> },
          { label: tr('In 360° review'), value: stats.inReview, icon: <Building2 className="h-4 w-4" /> },
          { label: tr('Completed'), value: stats.completed, icon: <ShieldCheck className="h-4 w-4" /> },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <div className="mb-1 flex items-center gap-1.5 text-muted-foreground">
                {s.icon}
                <span className="text-xs font-medium">{s.label}</span>
              </div>
              <p className="text-xl font-bold tabular-nums">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border bg-card p-3">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('Search name, email, position, phone or code…')} className="ps-9" aria-label={tr('Search the directory')} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <FilterSelect label={tr('Status')} value={statusFilter} onChange={(v) => setStatusFilter(v as typeof statusFilter)}
            options={[['ACTIVE', tr('Active staff')], ['LEFT', tr('Left the organization')], ['ALL', tr('Active and left')]]} />
          <FilterSelect label={tr('Department')} value={deptFilter} onChange={setDeptFilter}
            options={[['ALL', tr('All departments')], ...departments.map((d) => [d, d] as [string, string])]} />
          <FilterSelect label={tr('Supervisor')} value={supervisorFilter} onChange={(v) => { setSupervisorFilter(v); if (v === 'ALL' || v === 'NONE') setWholeTeam(false) }}
            options={[['ALL', tr('Any supervisor')], ['NONE', tr('No supervisor')], ...supervisors.map((s) => [s.id, `${s.name} (${s.reports})`] as [string, string])]} />
          <FilterSelect label={tr('Account')} value={accountFilter} onChange={(v) => setAccountFilter(v as typeof accountFilter)}
            options={[['ALL', tr('Any account status')], ['ACTIVATED', tr('Activated')], ['NOT_ACTIVATED', tr('Not activated yet')]]} />
          <FilterSelect label={tr('Appraisal')} value={appraisalFilter} onChange={setAppraisalFilter}
            options={[['ALL', tr('Any appraisal status')], ...Object.entries(APPRAISAL_LABELS).map(([k, v]) => [k, v.label] as [string, string])]} />
          <FilterSelect label={tr('HR access')} value={hrFilter} onChange={(v) => setHrFilter(v as typeof hrFilter)}
            options={[['ALL', tr('Everyone')], ['HR', tr('HR staff only')], ['NOT_HR', tr('Not HR staff')]]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted-foreground">
              {tr('Showing')} <span className="font-semibold text-foreground">{filtered.length}</span> {tr('of {employees}', { employees: employees.length })}
            </span>
            {supervisorFilter !== 'ALL' && supervisorFilter !== 'NONE' && (
              <label className="flex items-center gap-2 text-muted-foreground">
                <Switch checked={wholeTeam} onCheckedChange={setWholeTeam} aria-label={tr('Include indirect reports')} />
                {tr('Include their whole team (indirect reports too)')}
              </label>
            )}
          </div>
          {filtersOn && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {tr('Clear filters')}
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          {loading ? (
            <div className="flex items-center justify-center p-10 text-muted-foreground">
              <Loader2 className="me-2 h-4 w-4 animate-spin" /> {tr('Loading the directory…')}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('Employee')}</TableHead>
                  <TableHead className="hidden md:table-cell">{tr('Department')}</TableHead>
                  <TableHead className="hidden lg:table-cell">{tr('Work email')}</TableHead>
                  <TableHead className="hidden sm:table-cell">{tr('Supervisor')}</TableHead>
                  <TableHead className="text-center">{tr('Account')}</TableHead>
                  <TableHead className="hidden text-center sm:table-cell">{tr('Appraisal')}</TableHead>
                  <TableHead className="text-end">{tr('Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => {
                  const appraisal = APPRAISAL_LABELS[e.appraisalStatus ?? 'NOT_STARTED'] ?? APPRAISAL_LABELS.NOT_STARTED
                  return (
                    <TableRow key={e.id} className={cn(e.active === false && 'opacity-60')}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Initials name={e.fullName} size="sm" />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-medium">
                              {e.fullName}
                              {e.isHR && (
                                <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-800">
                                  {tr('HR')}
                                </span>
                              )}
                              {e.active === false && (
                                <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-700">
                                  {tr('Left')}{e.leftAt ? ` ${new Date(e.leftAt).toISOString().slice(0, 10)}` : ''}
                                </span>
                              )}
                              {e.id === selfEmployeeId && (
                                <span className="text-[10px] font-medium uppercase tracking-wide text-brand-700">{tr('you')}</span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {e.code} · {e.position}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{e.department}</TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{e.email}</TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                        {e.topLevel ? (
                          <span className="italic">{tr('Top of organization')}</span>
                        ) : (
                          (e.supervisorName ?? <span className="font-medium text-amber-700">{tr('Not assigned')}</span>)
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {e.hasAccount ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                            <BadgeCheck className="h-3.5 w-3.5" /> {tr('Activated')}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                            {tr('Not activated')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-center sm:table-cell">
                        <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', appraisal.cls)}>
                          {appraisal.label}
                        </span>
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => openEdit(e)} aria-label={tr("Edit {x}", { x: e.fullName })}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {e.hasAccount && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => resetPassword(e)}
                              aria-label={tr('Reset password for {fullName}', { fullName: e.fullName })}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {e.id !== selfEmployeeId &&
                            (e.active === false ? (
                              <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setActive(e, true)} aria-label={tr("Reactivate {x}", { x: e.fullName })} title={tr('Reactivate')}>
                                <UserCheck className="h-3.5 w-3.5" />
                              </Button>
                            ) : (
                              <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setConfirmLeave(e)} aria-label={tr('Mark {fullName} as left', { fullName: e.fullName })} title={tr('Mark as left')}>
                                <UserX className="h-3.5 w-3.5" />
                              </Button>
                            ))}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-red-600 hover:text-red-700"
                            onClick={() => setConfirmDelete(e)}
                            aria-label={tr("Remove {x}", { x: e.fullName })}
                            title={tr('Remove (only without appraisal history)')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      {tr('No employees match your search.')}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Add / edit dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? tr("Edit {x}", { x: form.fullName }) : tr('Add an employee')}</DialogTitle>
            <DialogDescription>
              {form.id
                ? tr('HR-owned profile fields. Changes apply to the directory and, for the supervisor, to how 360° reviews are routed.')
                : tr('The employee appears in the directory immediately and activates their account by searching their name on the sign-in screen.')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="emp-name">{tr('Full name *')}</Label>
              <Input id="emp-name" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} placeholder={tr('e.g. Rana Haddad')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-email">{tr('Work email *')}</Label>
              <Input id="emp-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder={tr('Your work email')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-position">{tr('Position *')}</Label>
              <Input id="emp-position" value={form.position} onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))} placeholder={tr('e.g. Case Officer')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-dept">{tr('Department *')}</Label>
              <Input
                id="emp-dept"
                list="dept-options"
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                placeholder={tr('Choose or type a department')}
                autoComplete="off"
              />
              <datalist id="dept-options">
                {departments.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-phone">{tr('Phone')}</Label>
              <Input id="emp-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+961 …" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-hire">{tr('Hire date')}</Label>
              <Input id="emp-hire" type="date" value={form.hireDate} onChange={(e) => setForm((f) => ({ ...f, hireDate: e.target.value }))} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
              <div>
                <Label htmlFor="emp-top" className="text-sm">
                  {tr('Top of the organization — no supervisor')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {tr('For the person nobody reports above, e.g. the Board Chair. They are not appraised in the app. Everyone else, including the CEO, needs a supervisor.')}
                </p>
              </div>
              <Switch
                id="emp-top"
                checked={form.topLevel}
                onCheckedChange={(v) => setForm((f) => ({ ...f, topLevel: v, supervisorId: v ? '' : f.supervisorId }))}
              />
            </div>
            {!form.topLevel && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>{tr('Supervisor *')}</Label>
                <PersonPicker
                  people={employees.filter((e) => e.id !== form.id && e.active !== false)}
                  value={form.supervisorId}
                  onChange={(v) => setForm((f) => ({ ...f, supervisorId: v }))}
                  placeholder={tr('Who does this employee report to?')}
                />
              </div>
            )}
            {sessionRole === 'HR' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="emp-salary">{tr('Monthly base salary (HR only)')}</Label>
                <Input
                  id="emp-salary"
                  type="number"
                  min={0}
                  value={form.salary}
                  onChange={(e) => setForm((f) => ({ ...f, salary: e.target.value }))}
                  placeholder={tr('Used to calculate the raise budget')}
                />
              </div>
            )}
            {form.id && (
              <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
                <div>
                  <Label htmlFor="emp-ishr" className="text-sm">
                    {tr('HR staff member')}
                  </Label>
                  <p className="text-xs text-muted-foreground">{tr('HR can open the HR dashboard and every final appraisal.')}</p>
                </div>
                <Switch id="emp-ishr" checked={form.isHR} onCheckedChange={(v) => setForm((f) => ({ ...f, isHR: v }))} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              {tr('Cancel')}
            </Button>
            <Button onClick={saveEmployee} disabled={saving || !formValid}>
              {saving ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : null}
              {form.id ? tr('Save changes') : tr('Add to directory')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import dialog */}
      <DirectoryImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onDone={async () => {
          await load()
          onChanged?.()
        }}
      />

      {/* Mark as left */}
      <Dialog open={!!confirmLeave} onOpenChange={(o) => !o && setConfirmLeave(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Mark {fullName} as having left?', { fullName: confirmLeave?.fullName })}</DialogTitle>
            <DialogDescription>
              {tr('Their appraisal history is kept. They can no longer sign in, and they are removed from people pickers and reviewer selection. HR is told about any reviews, goal approvals or direct reports that need a new owner.')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="left-at">{tr('Last working day')}</Label>
            <Input id="left-at" type="date" value={leftAt} onChange={(e) => setLeftAt(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmLeave(null)}>
              {tr('Cancel')}
            </Button>
            <Button onClick={() => confirmLeave && setActive(confirmLeave, false)}>
              <UserX className="me-1.5 h-4 w-4" /> {tr('Mark as left')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!resetCredential} onOpenChange={(open) => !open && setResetCredential(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Temporary password for {name}', { name: resetCredential?.name })}</DialogTitle>
            <DialogDescription>
              {tr('This unique password is shown once. Share it securely with {email}, then ask them to change it after signing in.', { email: resetCredential?.email })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={resetCredential?.password ?? ''} className="font-mono" />
            <Button type="button" variant="outline" onClick={() => resetCredential && navigator.clipboard.writeText(resetCredential.password)}>
              <Copy className="me-1.5 h-4 w-4" /> {tr('Copy')}
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setResetCredential(null)}>{tr('Done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Remove {fullName}?', { fullName: confirmDelete?.fullName })}</DialogTitle>
            <DialogDescription>
              {tr('This deletes their directory entry and login account. Employees with appraisal history cannot be deleted — edit the profile instead.')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              {tr('Keep employee')}
            </Button>
            <Button variant="destructive" onClick={deleteEmployee}>
              <Trash2 className="me-1.5 h-4 w-4" /> {tr('Remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className={cn('w-full min-w-0 [&>span]:truncate', value !== options[0]?.[0] && 'border-brand-600 ring-1 ring-brand-600/30')}
          aria-label={label}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
