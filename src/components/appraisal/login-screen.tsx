'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Languages } from 'lucide-react'
import { useLocale } from '@/components/i18n-provider'
import { ArrowRight, ClipboardList, KeyRound, LayoutDashboard, Loader2, LogIn, Settings2, ShieldCheck, UserRound, UserRoundPlus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'
import { ActivationFlow, type LoginSession } from './activation'
import { tr, localizedList } from '@/lib/i18n'

// ============================================================
// Sign-in screen — how everyone gets in:
//   · Employees sign in with their work email + password.
//   · First time? "Find yourself" — search the HR employee
//     directory by name, set a password, continue.
//   · HR signs in to reach the HR dashboard & every final
//     appraisal form; Admin manages the directory.
// ============================================================

// Each row renders the same three stacked lines (name / credentials / what
// you can explore) so every column lines up across rows — nothing truncates.
const DEMO_ACCOUNTS = localizedList([
  {
    label: 'Employee — Maya Tannous',
    email: 'maya.tannous@inara-demo.org',
    password: 'inara2024',
    note: 'Self-assessment, reviews, history',
    icon: UserRound,
  },
  {
    label: 'HR Director — Omar Faris',
    email: 'omar.faris@inara-demo.org',
    password: 'inara2024',
    note: 'HR dashboard · all final appraisals · directory',
    icon: LayoutDashboard,
  },
  {
    label: 'Administrator',
    email: 'admin@inara-demo.org',
    password: 'admin2024',
    note: 'Employee directory & settings',
    icon: Settings2,
  },
], ['label', 'note'])

const HOW_IT_WORKS = localizedList([
  { icon: <Users className="h-4 w-4" />, text: 'HR adds or imports employees into the directory' },
  { icon: <UserRoundPlus className="h-4 w-4" />, text: 'You sign in — first time, just search your name and continue' },
  { icon: <ClipboardList className="h-4 w-4" />, text: 'Complete the 360° form — routed to supervisor, colleague & report' },
  { icon: <ShieldCheck className="h-4 w-4" />, text: 'HR reviews every final appraisal with a salary-raise proposal' },
], ['text'])

export function LoginScreen({ onLoggedIn }: { onLoggedIn: (session: LoginSession) => void }) {
  const { toast } = useToast()
  const t = useTranslations('login')
  const { locale, setLocale } = useLocale()
  const [mode, setMode] = useState<'signin' | 'forgot' | 'reset'>('signin')
  const [resetToken, setResetToken] = useState<string | null>(null)
  const [newPw, setNewPw] = useState('')
  const [newPw2, setNewPw2] = useState('')
  const [info, setInfo] = useState<string | null>(null)
  // The demo-accounts panel only appears when the server runs in demo mode.
  const [demoMode, setDemoMode] = useState(false)
  useEffect(() => {
    api<{ demoMode: boolean }>('/api/config').then((c) => setDemoMode(c.demoMode)).catch(() => setDemoMode(false))
  }, [])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function signIn(nextEmail = email, nextPassword = password) {
    setError(null)
    if (!nextEmail.trim() || !nextPassword) {
      setError(tr('Please enter your work email and password.'))
      return
    }
    setSubmitting(true)
    try {
      const res = await api<{ session: LoginSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: nextEmail, password: nextPassword }),
      })
      onLoggedIn(res.session)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  // A reset link opens the app with ?reset=<token>.
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('reset')
    if (token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the reset link once on load
      setResetToken(token)
      setMode('reset')
    }
  }, [])

  async function requestReset() {
    setError(null)
    setSubmitting(true)
    try {
      const res = await api<{ message: string }>('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) })
      setInfo(res.message)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function setNewPassword() {
    setError(null)
    if (newPw.length < 12) {
      setError(tr('Use at least 12 characters.'))
      return
    }
    if (newPw !== newPw2) {
      setError(tr('The two passwords do not match.'))
      return
    }
    setSubmitting(true)
    try {
      await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token: resetToken, password: newPw }) })
      window.history.replaceState(null, '', window.location.pathname)
      setMode('signin')
      setInfo(t('resetDone'))
      setNewPw('')
      setNewPw2('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  function quickFill(account: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(account.email)
    setPassword(account.password)
    setError(null)
    signIn(account.email, account.password)
    toast({ title: tr('Signing in…'), description: account.label })
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-gradient-to-br from-brand-950 via-slate-950 to-slate-900 lg:flex-row lg:items-center">
      <div className="inara-stripe absolute inset-x-0 top-0 h-1.5" aria-hidden />
      <button
        type="button"
        onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
        className="absolute end-4 top-4 z-10 flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20"
      >
        <Languages className="h-4 w-4" /> {locale === 'ar' ? tr('English') : 'العربية'}
      </button>
      {/* Brand panel */}
      <div className="flex flex-1 flex-col justify-center px-6 py-10 text-slate-100 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-lg">
          <div className="mb-6 flex items-center gap-4">
            <img src="/inara-logo-white.png" alt="INARA" className="h-24 w-auto" />
            <div className="border-s border-white/20 ps-4">
              <p className="text-xl font-bold tracking-tight text-white">{tr('360° Appraisal')}</p>
              <p className="text-sm text-brand-200">{tr('Performance Appraisal & Employee Development')}</p>
            </div>
          </div>
          <h1 className="text-2xl font-bold leading-snug text-white sm:text-3xl">{t('headline')}</h1>
          <p className="mt-2 text-sm text-brand-100/80">{t('subhead')}</p>
          <ul className="mt-6 space-y-2.5 text-sm text-brand-100/90">
            {HOW_IT_WORKS.map((s) => (
              <li key={s.text} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-brand-300">
                  {s.icon}
                </span>
                <span className="leading-snug">{s.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Sign-in card */}
      <div className="flex flex-1 items-center justify-center px-4 pb-10 sm:px-6 lg:py-10">
        <div className="w-full max-w-lg space-y-4">
          <Card className="border-none shadow-2xl">
            <CardContent className="p-6">
              {mode === 'forgot' ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-semibold">{t('forgotTitle')}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{t('forgotHelp')}</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="forgot-email">{t('email')}</Label>
                    <Input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                  </div>
                  {info && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{info}</p>}
                  {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                  <Button className="w-full" onClick={requestReset} disabled={submitting || !email.trim()}>
                    {t('sendLink')}
                  </Button>
                  <Button variant="ghost" className="w-full" onClick={() => { setMode('signin'); setInfo(null); setError(null) }}>
                    {t('back')}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">{tr('No email? HR can also reset your password from the directory.')}</p>
                </div>
              ) : mode === 'reset' ? (
                <div className="space-y-4">
                  <p className="font-semibold">{t('forgotTitle')}</p>
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-1">{t('newPassword')}</Label>
                    <Input id="reset-1" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-2">{t('confirmPassword')}</Label>
                    <Input id="reset-2" type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} autoComplete="new-password" />
                  </div>
                  {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                  <Button className="w-full" onClick={setNewPassword} disabled={submitting || newPw.length < 12}>
                    {t('setPassword')}
                  </Button>
                  <Button variant="ghost" className="w-full" onClick={() => { setMode('signin'); setError(null); window.history.replaceState(null, '', window.location.pathname) }}>
                    {t('back')}
                  </Button>
                </div>
              ) : (
              <Tabs defaultValue="signin">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="signin">
                    <LogIn className="me-1.5 h-4 w-4" /> {t('signIn')}
                  </TabsTrigger>
                  <TabsTrigger value="activate">
                    <UserRoundPlus className="me-1.5 h-4 w-4" /> {t('firstTime')}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="signin" className="mt-5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      signIn()
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="login-email">{t('email')}</Label>
                      <Input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={tr('Your work email')}
                        autoComplete="email"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="login-password">{t('password')}</Label>
                        <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => { setMode('forgot'); setError(null); setInfo(null) }}>
                          {t('forgot')}
                        </button>
                      </div>
                      <Input
                        id="login-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={tr('Your password')}
                        autoComplete="current-password"
                        required
                      />
                    </div>
                    {info && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{info}</p>}
                    {error && (
                      <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                        {error}
                      </p>
                    )}
                    <Button type="submit" className="w-full" disabled={submitting}>
                      {submitting ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <KeyRound className="me-1.5 h-4 w-4" />}
                      {submitting ? '…' : t('signIn')}
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">
                      {tr('New employee? Use the')} <span className="font-medium text-brand-700">{tr('First time')}</span> {tr('tab — search your name in the directory and set your password.')}
                    </p>
                  </form>
                </TabsContent>

                <TabsContent value="activate" className="mt-5">
                  <ActivationFlow compact onDone={onLoggedIn} />
                </TabsContent>
              </Tabs>
              )}
            </CardContent>
          </Card>

          {demoMode && (
          <Card className="border-white/15 bg-white/10 text-slate-100 backdrop-blur">
            <CardContent className="p-5">
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-200">
                <ShieldCheck className="h-4 w-4" /> {tr('Demo accounts — one click to explore')}
              </p>
              <div className="grid gap-2">
                {DEMO_ACCOUNTS.map((a) => {
                  const Icon = a.icon
                  return (
                    <button
                      key={a.email}
                      type="button"
                      onClick={() => quickFill(a)}
                      aria-label={tr('Sign in as {label}', { label: a.label })}
                      className="group flex w-full items-center gap-3 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-start transition-colors hover:border-brand-400 hover:bg-brand-500/10"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 text-brand-300">
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">{a.label}</span>
                        <span className="block truncate font-mono text-[11px] leading-5 text-slate-300">
                          {a.email} · {a.password}
                        </span>
                        <span className="block truncate text-xs leading-5 text-brand-200/80">{a.note}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-center gap-1 text-brand-300">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-brand-400/40 bg-brand-500/15 transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
                          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
                        </span>
                        <span className="text-[10px] font-semibold leading-none">{tr('Sign in')}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-3 text-xs text-slate-300">
                {tr('Every employee signs in with their work email. Default demo password:')} <span className="font-mono">{tr('inara2024')}</span> {tr('— change it any time from the user menu.')}
              </p>
            </CardContent>
          </Card>
          )}
        </div>
      </div>
    </div>
  )
}
