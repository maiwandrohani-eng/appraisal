'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { api, apiDownload } from '@/lib/client'
import { DEPARTMENTS } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { Initials, type EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'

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

type ParsedRow = {
  fullName: string
  email: string
  position: string
  department: string
  phone?: string
  hireDate?: string
  supervisorEmail?: string
}

const APPRAISAL_LABELS: Record<string, { label: string; cls: string }> = {
  NOT_STARTED: { label: 'Not started', cls: 'bg-stone-100 text-stone-600' },
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700' },
  SUBMITTED: { label: 'In 360° review', cls: 'bg-amber-100 text-amber-800' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
}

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
  const [showLeavers, setShowLeavers] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState<DirectoryEmployee | null>(null)
  const [leftAt, setLeftAt] = useState(new Date().toISOString().slice(0, 10))
  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })
  const [saving, setSaving] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<DirectoryEmployee | null>(null)
  const [resetCredential, setResetCredential] = useState<{ name: string; email: string; password: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api<{ employees: DirectoryEmployee[] }>('/api/employees')
      setEmployees(res.employees)
    } catch (err) {
      toast({ title: 'Could not load the directory', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return employees.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false
      if (!showLeavers && e.active === false) return false
      if (!q) return true
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q)
      )
    })
  }, [employees, query, deptFilter, showLeavers])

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
        toast({ title: 'Employee updated', description: `${form.fullName}'s profile has been saved.` })
      } else {
        await api('/api/employees', { method: 'POST', body: JSON.stringify(form) })
        toast({
          title: 'Employee added to the directory',
          description: `${form.fullName} can now activate their account by searching their name on the sign-in screen.`,
        })
      }
      setEditOpen(false)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: 'Could not save the employee', description: (err as Error).message, variant: 'destructive' })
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
        title: active ? `${e.fullName} reactivated` : `${e.fullName} marked as left`,
        description: !active && res.followUp.length ? `Follow up: ${res.followUp.join('; ')}.` : undefined,
      })
      setConfirmLeave(null)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: 'Could not update', description: (err as Error).message, variant: 'destructive' })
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
      toast({ title: 'Could not reset the password', description: (err as Error).message, variant: 'destructive' })
    }
  }

  async function deleteEmployee() {
    if (!confirmDelete) return
    try {
      await api(`/api/employees?id=${confirmDelete.id}`, { method: 'DELETE' })
      toast({ title: 'Employee removed', description: `${confirmDelete.fullName} was removed from the directory.` })
      setConfirmDelete(null)
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: 'Could not remove the employee', description: (err as Error).message, variant: 'destructive' })
      setConfirmDelete(null)
    }
  }

  async function exportCsv() {
    try {
      await apiDownload('/api/employees/export', 'inara-employee-directory.csv')
      toast({ title: 'Export ready', description: 'The employee directory was downloaded as a CSV file.' })
    } catch (err) {
      toast({ title: 'Export failed', description: (err as Error).message, variant: 'destructive' })
    }
  }

  function downloadTemplate() {
    const header = 'Full Name,Email,Position,Department,Phone,Hire Date,Supervisor Email'
    const sample = [
      'Rana Haddad,rana.haddad@inara-demo.org,Communications Officer,Communications & Fundraising,+961 1 234 567,2025-11-03,amina.rahman@inara-demo.org',
      'Karim Nasser,karim.nasser@inara-demo.org,Finance Officer,Finance & Administration,,2025-12-01,amina.rahman@inara-demo.org',
    ].join('\n')
    const blob = new Blob(['\ufeff' + header + '\n' + sample], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'employee-import-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  function parseCsv(text: string): ParsedRow[] {
    const rows: string[][] = []
    let cur: string[] = ['']
    let inQuotes = false
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cur[cur.length - 1] += '"'
            i++
          } else inQuotes = false
        } else cur[cur.length - 1] += ch
      } else if (ch === '"') inQuotes = true
      else if (ch === ',') cur.push('')
      else if (ch === '\n') {
        rows.push(cur)
        cur = ['']
      } else if (ch !== '\r') cur[cur.length - 1] += ch
    }
    rows.push(cur)
    const clean = rows.filter((r) => r.some((c) => c.trim() !== ''))
    if (clean.length < 2) return []
    const header = clean[0].map((h) => h.trim().toLowerCase())
    const idx = (...names: string[]) => header.findIndex((h) => names.some((n) => h.includes(n)))
    const iName = idx('full name', 'fullname', 'name')
    const iEmail = idx('email')
    const iPosition = idx('position', 'title')
    const iDept = idx('department', 'dept')
    const iPhone = idx('phone')
    const iHire = idx('hire')
    const iSup = idx('supervisor')
    return clean.slice(1).map((r) => ({
      fullName: (r[iName] ?? '').trim(),
      email: (r[iEmail] ?? '').trim(),
      position: (r[iPosition] ?? '').trim(),
      department: (r[iDept] ?? '').trim(),
      phone: (r[iPhone] ?? '').trim() || undefined,
      hireDate: (r[iHire] ?? '').trim() || undefined,
      supervisorEmail: (r[iSup] ?? '').trim() || undefined,
    }))
  }

  async function runImport(rows: ParsedRow[]) {
    if (rows.length === 0) {
      toast({ title: 'Nothing to import', description: 'No data rows were found.', variant: 'destructive' })
      return
    }
    setImporting(true)
    try {
      const res = await api<{ added: number; skipped: { email: string; reason: string }[]; warnings: string[] }>(
        '/api/employees/import',
        { method: 'POST', body: JSON.stringify({ rows }) }
      )
      const skippedNote = res.skipped.length > 0 ? ` ${res.skipped.length} row(s) skipped.` : ''
      toast({
        title: `Imported ${res.added} employee${res.added === 1 ? '' : 's'}.${skippedNote}`,
        description:
          res.warnings.length > 0
            ? res.warnings[0]
            : res.added > 0
              ? 'They can now sign in with the "First time" tab by searching their name.'
              : undefined,
      })
      if (res.skipped.length > 0) {
        console.warn('Skipped rows:', res.skipped)
      }
      setImportOpen(false)
      setImportText('')
      if (fileInputRef.current) fileInputRef.current.value = ''
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: 'Import failed', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setImporting(false)
    }
  }

  async function importFromFile(file: File) {
    const text = await file.text()
    await runImport(parseCsv(text))
  }

  async function importFromPaste() {
    await runImport(parseCsv(importText))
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
            Employee Directory
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Add or import employees, keep their reporting lines current, and export the directory as CSV. New employees activate their
            own account by finding their name on the sign-in screen — then they complete their appraisal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <FileUp className="mr-1.5 h-4 w-4" /> Import CSV
          </Button>
          <Button onClick={openAdd}>
            <UserRoundPlus className="mr-1.5 h-4 w-4" /> Add employee
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'In directory', value: stats.total, icon: <Users className="h-4 w-4" /> },
          { label: 'Accounts activated', value: stats.activated, icon: <BadgeCheck className="h-4 w-4" /> },
          { label: 'In 360° review', value: stats.inReview, icon: <Building2 className="h-4 w-4" /> },
          { label: 'Completed', value: stats.completed, icon: <ShieldCheck className="h-4 w-4" /> },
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

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, position or code…" className="pl-9" aria-label="Search the directory" />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={showLeavers} onCheckedChange={setShowLeavers} aria-label="Show people who left" />
          Show people who left
        </label>
        <Select value={deptFilter} onValueChange={setDeptFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All departments</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          {loading ? (
            <div className="flex items-center justify-center p-10 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading the directory…
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead className="hidden md:table-cell">Department</TableHead>
                  <TableHead className="hidden lg:table-cell">Work email</TableHead>
                  <TableHead className="hidden sm:table-cell">Supervisor</TableHead>
                  <TableHead className="text-center">Account</TableHead>
                  <TableHead className="hidden text-center sm:table-cell">Appraisal</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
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
                                  HR
                                </span>
                              )}
                              {e.active === false && (
                                <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-700">
                                  Left{e.leftAt ? ` ${new Date(e.leftAt).toISOString().slice(0, 10)}` : ''}
                                </span>
                              )}
                              {e.id === selfEmployeeId && (
                                <span className="text-[10px] font-medium uppercase tracking-wide text-brand-700">you</span>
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
                          <span className="italic">Top of organization</span>
                        ) : (
                          (e.supervisorName ?? <span className="font-medium text-amber-700">Not assigned</span>)
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {e.hasAccount ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                            <BadgeCheck className="h-3.5 w-3.5" /> Activated
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                            Not activated
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-center sm:table-cell">
                        <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', appraisal.cls)}>
                          {appraisal.label}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => openEdit(e)} aria-label={`Edit ${e.fullName}`}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {e.hasAccount && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => resetPassword(e)}
                              aria-label={`Reset password for ${e.fullName}`}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {e.id !== selfEmployeeId &&
                            (e.active === false ? (
                              <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setActive(e, true)} aria-label={`Reactivate ${e.fullName}`} title="Reactivate">
                                <UserCheck className="h-3.5 w-3.5" />
                              </Button>
                            ) : (
                              <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setConfirmLeave(e)} aria-label={`Mark ${e.fullName} as left`} title="Mark as left">
                                <UserX className="h-3.5 w-3.5" />
                              </Button>
                            ))}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-red-600 hover:text-red-700"
                            onClick={() => setConfirmDelete(e)}
                            aria-label={`Remove ${e.fullName}`}
                            title="Remove (only without appraisal history)"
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
                      No employees match your search.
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
            <DialogTitle>{form.id ? `Edit ${form.fullName}` : 'Add an employee'}</DialogTitle>
            <DialogDescription>
              {form.id
                ? 'HR-owned profile fields. Changes apply to the directory and, for the supervisor, to how 360° reviews are routed.'
                : 'The employee appears in the directory immediately and activates their account by searching their name on the sign-in screen.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="emp-name">Full name *</Label>
              <Input id="emp-name" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} placeholder="e.g. Rana Haddad" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-email">Work email *</Label>
              <Input id="emp-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="Your work email" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-position">Position *</Label>
              <Input id="emp-position" value={form.position} onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))} placeholder="e.g. Case Officer" />
            </div>
            <div className="space-y-1.5">
              <Label>Department *</Label>
              <Select value={form.department} onValueChange={(v) => setForm((f) => ({ ...f, department: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select department" />
                </SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-phone">Phone</Label>
              <Input id="emp-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+961 …" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-hire">Hire date</Label>
              <Input id="emp-hire" type="date" value={form.hireDate} onChange={(e) => setForm((f) => ({ ...f, hireDate: e.target.value }))} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
              <div>
                <Label htmlFor="emp-top" className="text-sm">
                  Top of the organization — no supervisor
                </Label>
                <p className="text-xs text-muted-foreground">
                  For the person nobody reports above, e.g. the Board Chair. They are not appraised in the app. Everyone else, including
                  the CEO, needs a supervisor.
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
                <Label>Supervisor *</Label>
                <PersonPicker
                  people={employees.filter((e) => e.id !== form.id && e.active !== false)}
                  value={form.supervisorId}
                  onChange={(v) => setForm((f) => ({ ...f, supervisorId: v }))}
                  placeholder="Who does this employee report to?"
                />
              </div>
            )}
            {sessionRole === 'HR' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="emp-salary">Monthly base salary (HR only)</Label>
                <Input
                  id="emp-salary"
                  type="number"
                  min={0}
                  value={form.salary}
                  onChange={(e) => setForm((f) => ({ ...f, salary: e.target.value }))}
                  placeholder="Used to calculate the raise budget"
                />
              </div>
            )}
            {form.id && (
              <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
                <div>
                  <Label htmlFor="emp-ishr" className="text-sm">
                    HR staff member
                  </Label>
                  <p className="text-xs text-muted-foreground">HR can open the HR dashboard and every final appraisal.</p>
                </div>
                <Switch id="emp-ishr" checked={form.isHR} onCheckedChange={(v) => setForm((f) => ({ ...f, isHR: v }))} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveEmployee} disabled={saving || !formValid}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {form.id ? 'Save changes' : 'Add to directory'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import employees from CSV</DialogTitle>
            <DialogDescription>
              Columns: Full Name, Email, Position, Department, Phone, Hire Date, Supervisor Email. Existing emails are skipped — nothing
              is duplicated.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) importFromFile(file)
                }}
              />
              <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={importing}>
                <FileUp className="mr-1.5 h-4 w-4" /> Choose a CSV file
              </Button>
              <Button variant="ghost" size="sm" onClick={downloadTemplate}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Download template
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="import-paste">…or paste CSV rows</Label>
              <Textarea
                id="import-paste"
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                className="font-mono text-xs"
                placeholder={'Full Name,Email,Position,Department,Supervisor Email\nRana Haddad,rana@inara-demo.org,Communications Officer,Communications & Fundraising,amina.rahman@inara-demo.org'}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportOpen(false)} disabled={importing}>
                Cancel
              </Button>
              <Button onClick={importFromPaste} disabled={importing || importText.trim().length === 0}>
                {importing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                Import rows
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Mark as left */}
      <Dialog open={!!confirmLeave} onOpenChange={(o) => !o && setConfirmLeave(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark {confirmLeave?.fullName} as having left?</DialogTitle>
            <DialogDescription>
              Their appraisal history is kept. They can no longer sign in, and they are removed from people pickers and reviewer
              selection. HR is told about any reviews, goal approvals or direct reports that need a new owner.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="left-at">Last working day</Label>
            <Input id="left-at" type="date" value={leftAt} onChange={(e) => setLeftAt(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmLeave(null)}>
              Cancel
            </Button>
            <Button onClick={() => confirmLeave && setActive(confirmLeave, false)}>
              <UserX className="mr-1.5 h-4 w-4" /> Mark as left
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!resetCredential} onOpenChange={(open) => !open && setResetCredential(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Temporary password for {resetCredential?.name}</DialogTitle>
            <DialogDescription>
              This unique password is shown once. Share it securely with {resetCredential?.email}, then ask them to change it after signing in.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={resetCredential?.password ?? ''} className="font-mono" />
            <Button type="button" variant="outline" onClick={() => resetCredential && navigator.clipboard.writeText(resetCredential.password)}>
              <Copy className="mr-1.5 h-4 w-4" /> Copy
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setResetCredential(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {confirmDelete?.fullName}?</DialogTitle>
            <DialogDescription>
              This deletes their directory entry and login account. Employees with appraisal history cannot be deleted — edit the profile
              instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Keep employee
            </Button>
            <Button variant="destructive" onClick={deleteEmployee}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
