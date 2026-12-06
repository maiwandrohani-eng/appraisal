'use client'

import { useEffect, useState } from 'react'
import { CalendarCheck, Crown, Database, Download, HardDrive, Info, Loader2, Mail, RotateCcw, ShieldAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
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
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'
import { CyclesPanel } from './cycles-panel'
import { ScoringSettings } from './scoring-settings'
import type { EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'
import { tr } from '@/lib/i18n'

// ============================================================
// Admin settings — system information and demo-data management.
// Admin accounts manage the directory but never see the HR
// dashboard or appraisal forms.
// ============================================================

export function AdminSettings({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useToast()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [demoMode, setDemoMode] = useState(false)
  useEffect(() => {
    api<{ demoMode: boolean }>('/api/settings').then((r) => setDemoMode(r.demoMode)).catch(() => undefined)
  }, [])

  async function resetAll() {
    setResetting(true)
    try {
      await api('/api/admin/reset', { method: 'POST' })
      toast({ title: tr('Demo data reset'), description: tr('The demo organization was reseeded. Reload the page to sign in again.') })
      setConfirmOpen(false)
      onChanged?.()
      setTimeout(() => window.location.reload(), 900)
    } catch (err) {
      toast({ title: tr('Reset failed'), description: (err as Error).message, variant: 'destructive' })
      setConfirmOpen(false)
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Info className="h-5 w-5 text-brand-700" />
          {tr('System Settings')}
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {tr('Administrator area: platform information and demo-data management. Appraisal results are confidential — only HR sees the HR dashboard and the final appraisal forms.')}
        </p>
      </div>

      <CyclesPanel onChanged={onChanged} />

      <CeoPicker />

      <EligibilitySetting />

      <BackupsPanel />

      <OutboxPanel />

      <ScoringSettings />

      <Card>
        <CardContent className="space-y-2 p-5 text-sm">
          <h3 className="font-semibold">{tr('Roles')}</h3>
          <div className="grid gap-1.5 text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">{tr('Employee')}</span> {tr('— own appraisal, goals, reviews to complete, feedback and development.')}
            </p>
            <p>
              <span className="font-medium text-foreground">{tr('HR')}</span> {tr('— everything an employee has, plus the HR dashboard, raise decisions, goal-plan follow-up, reports, corrections, development programs and the directory. Give someone HR access with the “HR staff member” switch in the Employee Directory.')}
            </p>
            <p>
              <span className="font-medium text-foreground">{tr('Administrator')}</span> {tr('— directory, settings, corrections, development programs and the audit log. Cannot see appraisal answers, scores or salaries.')}
            </p>
          </div>
        </CardContent>
      </Card>

      {demoMode && (
      <Card>
        <CardContent className="space-y-3 p-5 text-sm">
          <h3 className="font-semibold">{tr('Default accounts')}</h3>
          <div className="grid gap-2 text-muted-foreground">
            <p>
              {tr('Administrator:')} <span className="font-mono text-foreground">{tr('admin@inara-demo.org')}</span> /{' '}
              <span className="font-mono text-foreground">{tr('admin2024')}</span>
            </p>
            <p>
              {tr('Employees: work email + default password')} <span className="font-mono text-foreground">{tr('inara2024')}</span> {tr('(until the employee or an admin changes it). Use the key icon in the directory to reset a password back to the default.')}
            </p>
          </div>
        </CardContent>
      </Card>
      )}

      {demoMode && (
      <Card className="border-red-200">
        <CardContent className="space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-semibold text-red-700">
            <ShieldAlert className="h-4 w-4" /> {tr('Danger zone')}
          </h3>
          <p className="text-sm text-muted-foreground">
            <Database className="me-1 inline h-3.5 w-3.5" />
            {tr('Reset the demo organization: all employees, accounts, appraisals and reviews are deleted and the demo data is reseeded.')}
          </p>
          <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
            <RotateCcw className="me-1.5 h-4 w-4" /> {tr('Reset demo data')}
          </Button>
        </CardContent>
      </Card>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Reset all demo data?')}</DialogTitle>
            <DialogDescription>
              {tr('Every profile, appraisal and review will be permanently deleted and reseeded. You will be signed out.')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {tr('Cancel')}
            </Button>
            <Button variant="destructive" onClick={resetAll} disabled={resetting}>
              {resetting ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <RotateCcw className="me-1.5 h-4 w-4" />}
              {tr('Reset everything')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// The administrator chooses which employee is the CEO — used for the
// "copy the CEO" option on anonymous feedback.
function CeoPicker() {
  const { toast } = useToast()
  const [employees, setEmployees] = useState<EmployeeDTO[]>([])
  const [ceoId, setCeoId] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([api<{ employees: EmployeeDTO[] }>('/api/employees'), api<{ ceo: { id: string } | null }>('/api/settings')])
      .then(([e, s]) => {
        setEmployees(e.employees)
        setCeoId(s.ceo?.id ?? '')
      })
      .catch((err) => toast({ title: tr('Could not load settings'), description: (err as Error).message, variant: 'destructive' }))
  }, [toast])

  async function save(id: string) {
    setCeoId(id)
    setSaving(true)
    try {
      const res = await api<{ ceo: { fullName: string } | null }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ceoEmployeeId: id }),
      })
      toast({ title: tr('CEO set to {x}', { x: res.ceo?.fullName ?? '—' }) })
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Crown className="h-4 w-4 text-brand-700" />
            {tr('CEO')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{tr('Employees can copy this person on anonymous feedback.')}</p>
        </div>
        <div className="w-full sm:w-80">
          <PersonPicker people={employees} value={ceoId} onChange={save} disabled={saving || employees.length === 0} placeholder={tr('Choose the CEO')} />
        </div>
      </CardContent>
    </Card>
  )
}

// New hires must be employed this many days before a cycle ends to be appraised.
function EligibilitySetting() {
  const { toast } = useToast()
  const [days, setDays] = useState('')
  useEffect(() => {
    api<{ minTenureDays: number }>('/api/settings').then((s) => setDays(String(s.minTenureDays))).catch(() => undefined)
  }, [])
  async function save() {
    try {
      const res = await api<{ minTenureDays: number }>('/api/settings', { method: 'PUT', body: JSON.stringify({ minTenureDays: Number(days) }) })
      toast({ title: tr('New hires need {minTenureDays} days in a period to be appraised', { minTenureDays: res.minTenureDays }) })
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    }
  }
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <CalendarCheck className="h-4 w-4 text-brand-700" /> {tr('Appraisal eligibility')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tr('Staff hired fewer than this many days before a period ends start with the next period. People who left are never appraised.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input type="number" min={0} max={180} className="w-24" value={days} onChange={(e) => setDays(e.target.value)} aria-label={tr('Days')} />
          <span className="text-muted-foreground">{tr('days')}</span>
          <Button size="sm" onClick={save}>{tr('Save')}</Button>
        </div>
      </CardContent>
    </Card>
  )
}

type Backup = { file: string; size: number; createdAt: string }

// Portable database export. Supabase Pro also provides its own daily backups.
function BackupsPanel() {
  const { toast } = useToast()
  const [data, setData] = useState<{ persistent: boolean; dir: string; lastBackupAt: string | null; backups: Backup[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => api<{ persistent: boolean; dir: string; lastBackupAt: string | null; backups: Backup[] }>('/api/admin/backups').then(setData).catch(() => undefined)
  useEffect(() => {
    load()
  }, [])

  async function backupNow() {
    setBusy(true)
    try {
      const res = await api<{ file: string }>('/api/admin/backups', { method: 'POST' })
      toast({ title: tr('Backup created'), description: res.file })
      load()
    } catch (err) {
      toast({ title: tr('Backup failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }
  async function download(file: string | null) {
    const res = await fetch(file ? `/api/admin/backups/${file}` : '/api/admin/backups/download', {
      cache: 'no-store',
    })
    if (!res.ok) return toast({ title: tr('Download failed'), variant: 'destructive' })
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = file ?? res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'inara-backup.json.gz'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold">
              <HardDrive className="h-4 w-4 text-brand-700" /> {tr('Backups')}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {tr('Supabase Pro takes daily database backups and keeps seven days; confirm restore points in Supabase → Database → Backups. This app’s downloadable archive is manual. Save copies outside Supabase when you need portable backups. ')}
              {tr('To restore, run')} <code>{tr('npx tsx scripts/restore-backup.ts <file> --yes')}</code> {tr('(this replaces all current data).')}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => download(null)}>
              <Download className="me-1.5 h-4 w-4" /> {tr('Download backup now')}
            </Button>
            {data?.persistent && (
              <Button size="sm" onClick={backupNow} disabled={busy}>
                {busy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <HardDrive className="me-1.5 h-4 w-4" />} {tr('Back up now')}
              </Button>
            )}
          </div>
        </div>
        {data?.persistent && data.backups.length === 0 && <p className="text-muted-foreground">{tr('No backups yet.')}</p>}
        {data && data.backups.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {data.backups.map((b) => (
              <li key={b.file} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-mono text-xs">{b.file}</span>
                <span className="text-xs text-muted-foreground">{tr('{x} KB', { x: (b.size / 1024).toFixed(0) })}</span>
                <Button size="sm" variant="ghost" onClick={() => download(b.file)} aria-label={tr("Download {x}", { x: b.file })}>
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

type Email = { id: string; to: string; subject: string; body: string; status: string; error: string | null; createdAt: string }

// Outgoing emails. Without SMTP settings they are recorded as "not sent".
function OutboxPanel() {
  const [data, setData] = useState<{ smtpConfigured: boolean; emails: Email[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    api<{ smtpConfigured: boolean; emails: Email[] }>('/api/admin/outbox').then(setData).catch(() => undefined)
  }, [])
  if (!data) return null
  return (
    <Card>
      <CardContent className="space-y-3 p-5 text-sm">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Mail className="h-4 w-4 text-brand-700" /> {tr('Email')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data.smtpConfigured
              ? tr('Email is configured — notifications and password-reset links are sent.')
              : tr('Email is not configured, so nothing is sent — in-app notifications still work. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in .env to send emails.')}
          </p>
        </div>
        {data.emails.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {data.emails.slice(0, 15).map((e) => (
              <li key={e.id} className="px-3 py-2">
                <button type="button" className="flex w-full items-center justify-between gap-3 text-start" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{e.subject}</span> <span className="text-xs text-muted-foreground">→ {e.to}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{e.status === 'SKIPPED' ? tr('not sent') : e.status.toLowerCase()}</span>
                </button>
                {open === e.id && <pre className="mt-2 whitespace-pre-wrap rounded bg-muted/50 p-2 text-xs">{e.body}</pre>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
