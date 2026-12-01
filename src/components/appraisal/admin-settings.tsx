'use client'

import { useEffect, useState } from 'react'
import { CalendarCheck, Crown, Database, Download, HardDrive, Info, Loader2, Mail, RotateCcw, ShieldAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { getToken } from '@/lib/client'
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
import type { EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'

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
      toast({ title: 'Demo data reset', description: 'The demo organization was reseeded. Reload the page to sign in again.' })
      setConfirmOpen(false)
      onChanged?.()
      setTimeout(() => window.location.reload(), 900)
    } catch (err) {
      toast({ title: 'Reset failed', description: (err as Error).message, variant: 'destructive' })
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
          System Settings
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Administrator area: platform information and demo-data management. Appraisal results are confidential — only HR sees the HR
          dashboard and the final appraisal forms.
        </p>
      </div>

      <CyclesPanel onChanged={onChanged} />

      <CeoPicker />

      <EligibilitySetting />

      <BackupsPanel />

      <OutboxPanel />

      <Card>
        <CardContent className="space-y-3 p-5 text-sm">
          <h3 className="font-semibold">Platform</h3>
          <div className="grid gap-2 text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Scoring weights:</span> supervisor 40% · colleague 25% · direct report 25% ·
              self 10% — re-normalized when a perspective is not applicable.
            </p>
            <p>
              <span className="font-medium text-foreground">Raise proposal:</span> deterministic mapping from the final score to 1–5%.
            </p>
            <p>
              <span className="font-medium text-foreground">Roles:</span> EMPLOYEE (appraisal tabs) · HR (dashboard + directory + final
              forms) · ADMIN (directory + settings).
            </p>
          </div>
        </CardContent>
      </Card>

      {demoMode && (
      <Card>
        <CardContent className="space-y-3 p-5 text-sm">
          <h3 className="font-semibold">Default accounts</h3>
          <div className="grid gap-2 text-muted-foreground">
            <p>
              Administrator: <span className="font-mono text-foreground">admin@inara-demo.org</span> /{' '}
              <span className="font-mono text-foreground">admin2024</span>
            </p>
            <p>
              Employees: work email + default password <span className="font-mono text-foreground">inara2024</span> (until the employee or
              an admin changes it). Use the key icon in the directory to reset a password back to the default.
            </p>
          </div>
        </CardContent>
      </Card>
      )}

      {demoMode && (
      <Card className="border-red-200">
        <CardContent className="space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-semibold text-red-700">
            <ShieldAlert className="h-4 w-4" /> Danger zone
          </h3>
          <p className="text-sm text-muted-foreground">
            <Database className="mr-1 inline h-3.5 w-3.5" />
            Reset the demo organization: all employees, accounts, appraisals and reviews are deleted and the demo data is reseeded.
          </p>
          <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
            <RotateCcw className="mr-1.5 h-4 w-4" /> Reset demo data
          </Button>
        </CardContent>
      </Card>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset all demo data?</DialogTitle>
            <DialogDescription>
              Every profile, appraisal and review will be permanently deleted and reseeded. You will be signed out.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={resetAll} disabled={resetting}>
              {resetting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-1.5 h-4 w-4" />}
              Reset everything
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
      .catch((err) => toast({ title: 'Could not load settings', description: (err as Error).message, variant: 'destructive' }))
  }, [toast])

  async function save(id: string) {
    setCeoId(id)
    setSaving(true)
    try {
      const res = await api<{ ceo: { fullName: string } | null }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ceoEmployeeId: id }),
      })
      toast({ title: `CEO set to ${res.ceo?.fullName ?? '—'}` })
    } catch (err) {
      toast({ title: 'Could not save', description: (err as Error).message, variant: 'destructive' })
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
            CEO
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Employees can copy this person on anonymous feedback.</p>
        </div>
        <div className="w-full sm:w-80">
          <PersonPicker people={employees} value={ceoId} onChange={save} disabled={saving || employees.length === 0} placeholder="Choose the CEO" />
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
      toast({ title: `New hires need ${res.minTenureDays} days in a period to be appraised` })
    } catch (err) {
      toast({ title: 'Could not save', description: (err as Error).message, variant: 'destructive' })
    }
  }
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <CalendarCheck className="h-4 w-4 text-brand-700" /> Appraisal eligibility
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Staff hired fewer than this many days before a period ends start with the next period. People who left are never appraised.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input type="number" min={0} max={180} className="w-24" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days" />
          <span className="text-muted-foreground">days</span>
          <Button size="sm" onClick={save}>Save</Button>
        </div>
      </CardContent>
    </Card>
  )
}

type Backup = { file: string; size: number; createdAt: string }

// Database backups: a full export, downloadable on demand anywhere; on hosts
// with lasting storage also kept automatically every day.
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
      toast({ title: 'Backup created', description: res.file })
      load()
    } catch (err) {
      toast({ title: 'Backup failed', description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }
  async function download(file: string | null) {
    const res = await fetch(file ? `/api/admin/backups/${file}` : '/api/admin/backups/download', {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) return toast({ title: 'Download failed', variant: 'destructive' })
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
              <HardDrive className="h-4 w-4 text-brand-700" /> Backups
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {data?.persistent
                ? `A full export of all data is taken automatically once a day while the app is in use; the newest 14 are kept in ${data.dir}.`
                : 'This host has no lasting storage, so backups are not stored here — download one regularly (e.g. weekly) and keep it somewhere safe. Also check your database provider’s own backups.'}{' '}
              To restore, run <code>npx tsx scripts/restore-backup.ts &lt;file&gt; --yes</code> (this replaces all current data).
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => download(null)}>
              <Download className="mr-1.5 h-4 w-4" /> Download backup now
            </Button>
            {data?.persistent && (
              <Button size="sm" onClick={backupNow} disabled={busy}>
                {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <HardDrive className="mr-1.5 h-4 w-4" />} Back up now
              </Button>
            )}
          </div>
        </div>
        {data?.persistent && data.backups.length === 0 && <p className="text-muted-foreground">No backups yet.</p>}
        {data && data.backups.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {data.backups.map((b) => (
              <li key={b.file} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-mono text-xs">{b.file}</span>
                <span className="text-xs text-muted-foreground">{(b.size / 1024).toFixed(0)} KB</span>
                <Button size="sm" variant="ghost" onClick={() => download(b.file)} aria-label={`Download ${b.file}`}>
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
            <Mail className="h-4 w-4 text-brand-700" /> Email
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data.smtpConfigured
              ? 'Email is configured — notifications and password-reset links are sent.'
              : 'Email is not configured, so nothing is sent — in-app notifications still work. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in .env to send emails.'}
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
                  <span className="shrink-0 text-xs text-muted-foreground">{e.status === 'SKIPPED' ? 'not sent' : e.status.toLowerCase()}</span>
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
