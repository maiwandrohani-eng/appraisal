'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, Loader2, Search, ShieldQuestion, UserRoundCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'
import { Initials, type EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'
import { tr } from '@/lib/i18n'

// ============================================================
// First-time activation — "search your name and continue".
// HR imports employees into the directory; the employee finds
// themselves here, sets a password, completes their reporting
// line and lands straight in their appraisal.
// ============================================================

type LookupMatch = {
  id: string
  fullName: string
  position: string
  department: string
  email: string
  supervisorName: string | null
  supervisorId: string | null
  topLevel?: boolean
}

type LookupResponse = {
  matches: LookupMatch[]
  supervisors: { id: string; fullName: string; position: string }[]
}

export type LoginSession = {
  userId: string
  email: string
  role: 'EMPLOYEE' | 'HR' | 'ADMIN'
  employee: EmployeeDTO | null
}

export function ActivationFlow({ onDone, compact = false }: { onDone: (session: LoginSession) => void; compact?: boolean }) {
  const { toast } = useToast()
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<LookupMatch[]>([])
  const [supervisors, setSupervisors] = useState<LookupResponse['supervisors']>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [selected, setSelected] = useState<LookupMatch | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [phone, setPhone] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const runLookup = useCallback(async (q: string) => {
    setSearching(true)
    try {
      const res = await api<LookupResponse>(`/api/auth/lookup?q=${encodeURIComponent(q)}`)
      setMatches(res.matches)
      setSupervisors(res.supervisors)
      setSearched(true)
    } catch (err) {
      toast({ title: tr('Directory search failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSearching(false)
    }
  }, [toast])

  useEffect(() => {
    if (selected) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => runLookup(query.trim()), 280)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query, selected, runLookup])

  function pick(match: LookupMatch) {
    setSelected(match)
    setEmail(match.email)
    setSupervisorId(match.supervisorId ?? '')
    setPhone('')
    setPassword('')
    setConfirm('')
  }

  async function activate() {
    if (!selected) return
    if (password.length < 12) {
      toast({ title: tr('Password too short'), description: tr('Please choose a password of at least 12 characters.'), variant: 'destructive' })
      return
    }
    if (password !== confirm) {
      toast({ title: tr('Passwords do not match'), description: tr('Please re-enter the same password twice.'), variant: 'destructive' })
      return
    }
    if (!supervisorId && !selected?.topLevel) {
      toast({ title: tr('Supervisor required'), description: tr('Please identify your supervisor to finish your profile.'), variant: 'destructive' })
      return
    }
    setSubmitting(true)
    try {
      const res = await api<{ session: LoginSession }>('/api/auth/activate', {
        method: 'POST',
        body: JSON.stringify({ employeeId: selected.id, email, password, supervisorId, phone }),
      })
      toast({
        title: tr('Welcome, {x}!', { x: selected.fullName.split(' ')[0] }),
        description: tr('Your account is active. Continue to your 360° appraisal.'),
      })
      onDone(res.session)
    } catch (err) {
      toast({ title: tr('Could not activate your account'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  if (selected) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
          <Initials name={selected.fullName} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{selected.fullName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {selected.position} · {selected.department}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
            <ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" /> {tr('Not you?')}
          </Button>
        </div>

        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="act-email">{tr('Work email (this becomes your sign-in email)')}</Label>
            <Input id="act-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr('Your work email')} autoComplete="email" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="act-pass">{tr('Create a password')}</Label>
              <Input id="act-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tr('At least 12 characters')} autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="act-confirm">{tr('Confirm password')}</Label>
              <Input id="act-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="act-phone">{tr('Phone (optional)')}</Label>
              <Input id="act-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+961 …" />
            </div>
            {selected.topLevel ? (
              <div className="space-y-1.5">
                <Label>{tr('Supervisor')}</Label>
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                  {tr('Top of the organization — no supervisor')}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="act-sup">{tr('Identify your supervisor *')}</Label>
                <PersonPicker
                  id="act-sup"
                  people={supervisors.filter((s) => s.id !== selected.id)}
                  value={supervisorId}
                  onChange={setSupervisorId}
                  placeholder={selected.supervisorName ? tr('{supervisorName} (from directory)', { supervisorName: selected.supervisorName }) : tr('Who do you report to?')}
                />
              </div>
            )}
          </div>
        </div>

        <Button className="w-full" onClick={activate} disabled={submitting || !email || password.length < 12 || password !== confirm || (!supervisorId && !selected.topLevel)}>
          {submitting ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <UserRoundCheck className="me-1.5 h-4 w-4" />}
          {submitting ? tr('Activating…') : tr('Activate my account & continue')}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {tr('Your details (name, position, department) come from the HR-managed employee directory.')}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="act-search">{tr('Find yourself in the employee directory')}</Label>
        <div className="relative">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="act-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr('Type your name, e.g. Rana Haddad')}
            className="ps-9"
            autoFocus={compact}
          />
          {searching && <Loader2 className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
        </div>
      </div>

      <div className="max-h-64 space-y-2 overflow-y-auto pe-1">
        {matches.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pick(m)}
            className="flex w-full items-center gap-3 rounded-xl border p-3 text-start transition-colors hover:border-brand-600 hover:bg-brand-50/50"
          >
            <Initials name={m.fullName} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{m.fullName}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {m.position} · {m.department}
              </span>
            </span>
            <span className="shrink-0 text-xs font-medium text-brand-700">{tr('This is me')}</span>
          </button>
        ))}
        {searched && !searching && matches.length === 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-dashed bg-muted/30 p-3.5 text-sm text-muted-foreground">
            <ShieldQuestion className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {tr('No match for “{query}”. Ask HR to add you to the employee directory — then come back and search your name again.', { query: query })}
            </span>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {tr('Only employees imported by HR appear here. Activation is one-time — afterwards you sign in with your email and password.')}
      </p>
    </div>
  )
}

// Post-login gate: an authenticated user whose account is not yet linked to a
// directory profile (edge case) — walks them through the same activation flow.
export function ProfileActivationGate({ email, onDone }: { email: string; onDone: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-brand-950 via-slate-900 to-brand-900 px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardContent className="p-6">
          <div className="mb-5 flex items-center gap-3">
            <img src="/inara-mark.png" alt="INARA" className="h-10 w-10" />
            <div>
              <h1 className="text-lg font-bold">{tr('Finish setting up your profile')}</h1>
              <p className="text-sm text-muted-foreground">{tr('Signed in as {email}', { email: email })}</p>
            </div>
          </div>
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{tr('Search your name in the HR employee directory and confirm it is you to continue.')}</span>
          </div>
          <ActivationFlow
            compact
            onDone={() => {
              onDone()
            }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
