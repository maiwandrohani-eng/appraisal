'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  BarChart3,
  ClipboardCheck,
  FileSignature,
  GraduationCap,
  Sprout,
  Wrench,
  Languages,
  ListChecks,
  Network,
  ScrollText,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Settings,
  MessageSquareHeart,
  ShieldCheck,
  Target,
  UserRoundCheck,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { useToast } from '@/hooks/use-toast'
import { api, clearLegacyToken, SESSION_EXPIRED_EVENT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { AdminSettings } from '@/components/appraisal/admin-settings'
import { HistoryTab } from '@/components/appraisal/history-tab'
import { HRDashboard } from '@/components/appraisal/hr-dashboard'
import { EmployeeDirectory } from '@/components/appraisal/employee-directory'
import { GoalPlanning } from '@/components/appraisal/goal-planning'
import { FeedbackTab } from '@/components/appraisal/feedback'
import { LoginScreen } from '@/components/appraisal/login-screen'
import { ProfileActivationGate, type LoginSession } from '@/components/appraisal/activation'
import { ReviewInbox } from '@/components/appraisal/review-inbox'
import { SelfAssessment } from '@/components/appraisal/self-assessment'
import { Initials, type EmployeeDTO, type ReviewTask } from '@/components/appraisal/shared'
import { NotificationBell } from '@/components/appraisal/notification-bell'
import { SignOffs } from '@/components/appraisal/signoffs'
import { TeamOverview } from '@/components/appraisal/team-overview'
import { HRGoalPlans } from '@/components/appraisal/hr-goal-plans'
import { Reports } from '@/components/appraisal/reports'
import { AuditLog } from '@/components/appraisal/audit-log'
import { Corrections } from '@/components/appraisal/corrections'
import { DevelopmentManage, MyDevelopment } from '@/components/appraisal/development'
import { useLocale } from '@/components/i18n-provider'
import { tr, localizedMap } from '@/lib/i18n'

// ============================================================
// Roles
//   EMPLOYEE — My appraisal (Self-Assessment · Goals · History) ·
//              Reviews to complete · Anonymous feedback
//   HR       — HR Dashboard (every final appraisal + raise proposal)
//              · Employee Directory · plus their own appraisal tabs
//   ADMIN    — Employee Directory · System settings (no dashboard,
//              no appraisal forms)
// ============================================================

type Session = LoginSession
type Role = Session['role']

const ROLE_BADGES: Record<Role, { label: string; cls: string }> = localizedMap({
  EMPLOYEE: { label: 'Employee', cls: 'bg-stone-200 text-stone-700' },
  HR: { label: 'HR', cls: 'bg-brand-100 text-brand-800' },
  ADMIN: { label: 'Admin', cls: 'bg-slate-800 text-white' },
}, ['label'])

export default function Home() {
  const { toast } = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [booting, setBooting] = useState(true)
  const [directory, setDirectory] = useState<EmployeeDTO[]>([])
  const [tab, setTab] = useState('self')
  const [reviews, setReviews] = useState<ReviewTask[]>([])
  const [goalApprovals, setGoalApprovals] = useState(0)
  const [signoffsPending, setSignoffsPending] = useState(0)
  const [feedbackUnread, setFeedbackUnread] = useState(0)
  const t = useTranslations()
  const { locale, setLocale } = useLocale()
  const [refreshKey, setRefreshKey] = useState(0)
  const [pwOpen, setPwOpen] = useState(false)
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwSaving, setPwSaving] = useState(false)

  const me = session?.employee ?? null
  const signedIn = useRef(false)
  useEffect(() => {
    signedIn.current = !!session
  }, [session])
  const role = session?.role ?? 'EMPLOYEE'

  // ---- session bootstrap ------------------------------------------------
  const loadDirectory = useCallback(async () => {
    try {
      const res = await api<{ employees: EmployeeDTO[] }>('/api/employees')
      setDirectory(res.employees)
    } catch {
      setDirectory([])
    }
  }, [])

  const loadSession = useCallback(async (): Promise<Session | null> => {
    try {
      const res = await api<{ session: Session | null }>('/api/auth/me')
      clearLegacyToken()
      setSession(res.session)
      if (res.session) {
        await loadDirectory()
        setTab(defaultTab(res.session.role))
      } else {
        setDirectory([])
      }
      return res.session
    } catch {
      setSession(null)
      return null
    }
  }, [loadDirectory])

  useEffect(() => {
    ;(async () => {
      await loadSession()
      setBooting(false)
    })()
  }, [])

  // Session expired (8 hours) or was ended elsewhere, e.g. after a password
  // change: go back to the sign-in screen instead of failing on every screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onExpired = () => {
      // Several requests fail together: show one message, after the screens'
      // own "could not load" errors so it replaces them.
      if (signedIn.current) {
        clearTimeout(timer)
        timer = setTimeout(() => toast({ title: tr('Your session has expired'), description: tr('Please sign in again to continue.') }), 400)
      }
      signedIn.current = false
      setSession(null)
      setDirectory([])
      setReviews([])
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
    }
  }, [toast])

  // ---- my review tasks ----------------------------------------------------
  const loadReviews = useCallback(async (employeeId: string | null) => {
    if (!employeeId) {
      setReviews([])
      return
    }
    try {
      const res = await api<{ reviews: ReviewTask[] }>('/api/reviews')
      setReviews(res.reviews)
    } catch {
      setReviews([])
    }
  }, [])

  useEffect(() => {
    loadReviews(me?.id ?? null)
  }, [me?.id, refreshKey, loadReviews])

  // ---- badges: goal approvals, sign-offs, unread feedback -----------------
  useEffect(() => {
    if (!me?.id) return
    api<{ awaitingMyApproval: number }>('/api/goal-plans')
      .then((res) => setGoalApprovals(res.awaitingMyApproval))
      .catch(() => setGoalApprovals(0))
    api<{ pending: number }>('/api/signoffs')
      .then((res) => setSignoffsPending(res.pending))
      .catch(() => setSignoffsPending(0))
    api<{ received: { unread: boolean }[]; sent: { unread: boolean }[]; copied: { unread: boolean }[] }>('/api/feedback')
      .then((res) => setFeedbackUnread([...res.received, ...res.sent, ...res.copied].filter((f) => f.unread).length))
      .catch(() => setFeedbackUnread(0))
  }, [me?.id, refreshKey, tab])

  // ---- handlers -----------------------------------------------------------
  function defaultTab(r: Role): string {
    if (r === 'HR') return 'hr'
    if (r === 'ADMIN') return 'directory'
    return 'self'
  }

  function handleLoggedIn(next: Session) {
    setSession(next)
    setTab(defaultTab(next.role))
    loadDirectory()
    setRefreshKey((k) => k + 1)
  }

  function handleSessionRefreshed() {
    loadSession()
    setRefreshKey((k) => k + 1)
  }

  async function signOut() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    clearLegacyToken()
    setSession(null)
    setDirectory([])
    setReviews([])
    setTab('self')
    toast({ title: tr('Signed out'), description: tr('Your session has ended.') })
  }

  function onProfileCreated(employee: EmployeeDTO) {
    setDirectory((prev) => {
      const others = prev.filter((e) => e.id !== employee.id)
      return [...others, employee].sort((a, b) => a.code.localeCompare(b.code))
    })
    setRefreshKey((k) => k + 1)
  }

  function refreshAll() {
    loadDirectory()
    loadReviews(me?.id ?? null)
    setRefreshKey((k) => k + 1)
  }

  async function changePassword() {
    if (pwNew.length < 12) {
      toast({ title: tr('Password too short'), description: tr('Use at least 12 characters.'), variant: 'destructive' })
      return
    }
    if (pwNew !== pwConfirm) {
      toast({ title: tr('Passwords do not match'), description: tr('Re-enter the same new password twice.'), variant: 'destructive' })
      return
    }
    setPwSaving(true)
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew }),
      })
      toast({ title: tr('Password changed'), description: tr('Use your new password the next time you sign in.') })
      setPwOpen(false)
      setPwCurrent('')
      setPwNew('')
      setPwConfirm('')
    } catch (err) {
      toast({ title: tr('Could not change the password'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setPwSaving(false)
    }
  }

  // ---- render gates -------------------------------------------------------
  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
        <img src="/inara-mark.png" alt="INARA" className="h-14 w-14 animate-pulse" />
        <p className="text-sm font-medium text-muted-foreground">{t('app.loading')}</p>
      </div>
    )
  }

  if (!session) {
    return <LoginScreen onLoggedIn={handleLoggedIn} />
  }

  if (session.role !== 'ADMIN' && !session.employee) {
    return <ProfileActivationGate email={session.email} onDone={handleSessionRefreshed} />
  }

  // ---- tab visibility -----------------------------------------------------
  const isEmployeeLike = role === 'EMPLOYEE' || role === 'HR'
  const pendingManager = reviews.filter((r) => r.relationship === 'SUPERVISOR' && r.status === 'PENDING').length
  const pendingSubordinate = reviews.filter((r) => r.relationship !== 'SUPERVISOR' && r.status === 'PENDING').length

  const managesPeople = !!me && directory.some((e) => e.supervisorId === me.id)
  const navGroups: NavGroup[] = [
    ...(role === 'HR'
      ? [{ title: t('nav.hrGroup'), items: [
          { key: 'hr', label: t('nav.hr'), icon: LayoutDashboard },
          { key: 'hr-goals', label: t('nav.hrGoals'), icon: ListChecks },
          { key: 'reports', label: t('nav.reports'), icon: BarChart3 },
          { key: 'directory', label: t('nav.directory'), icon: Users },
          { key: 'dev-manage', label: t('nav.devManage'), icon: GraduationCap },
          { key: 'corrections', label: t('nav.corrections'), icon: Wrench },
          { key: 'audit', label: t('nav.audit'), icon: ScrollText },
        ] }]
      : []),
    ...(role === 'ADMIN'
      ? [{ title: t('nav.adminGroup'), items: [
          { key: 'directory', label: t('nav.directory'), icon: Users },
          { key: 'dev-manage', label: t('nav.devManage'), icon: GraduationCap },
          { key: 'corrections', label: t('nav.corrections'), icon: Wrench },
          { key: 'audit', label: t('nav.audit'), icon: ScrollText },
          { key: 'settings', label: t('nav.settings'), icon: Settings },
        ] }]
      : []),
    ...(isEmployeeLike
      ? [
          { title: t('nav.myGroup'), items: [
            { key: 'self', label: t('nav.self'), icon: UserRoundCheck },
            { key: 'goals', label: t('nav.goals'), icon: Target, badge: goalApprovals },
            { key: 'history', label: t('nav.history'), icon: History },
            { key: 'development', label: t('nav.development'), icon: Sprout },
          ] },
          { title: t('nav.reviewsGroup'), items: [
            { key: 'manager', label: t('nav.manager'), icon: ClipboardCheck, badge: pendingManager },
            { key: 'subordinate', label: t('nav.subordinate'), icon: Users, badge: pendingSubordinate },
            { key: 'signoffs', label: t('nav.signoffs'), icon: FileSignature, badge: signoffsPending },
          ] },
          ...(managesPeople ? [{ title: t('nav.teamGroup'), items: [{ key: 'team', label: t('nav.team'), icon: Network }] }] : []),
          { title: t('nav.feedbackGroup'), items: [{ key: 'feedback', label: t('nav.feedback'), icon: MessageSquareHeart, badge: feedbackUnread }] },
        ]
      : []),
  ]

  const displayName = role === 'ADMIN' ? t('roles.sysadmin') : (me?.fullName ?? session.email)
  const roleBadge = { ...ROLE_BADGES[role], label: t(`roles.${role}`) }
  const roleCaption =
    role === 'ADMIN' ? t('roles.administrator') : role === 'HR' ? `${me?.position ?? 'HR'} · ${t('nav.hrGroup')}` : (me?.position ?? t('roles.EMPLOYEE'))

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="inara-stripe h-1" aria-hidden />
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <img src="/inara-mark.png" alt="" className="h-10 w-10" />
          <span className="font-heading text-2xl font-bold lowercase leading-none tracking-tight text-foreground" aria-label="INARA">
            {tr('inara')}
          </span>
          <span className="hidden h-8 w-px bg-border sm:block" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-sm font-semibold leading-tight sm:text-base">{t('app.title')}</p>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">{t('app.tagline')}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2">
              <Initials name={displayName} size="sm" />
              <span className="hidden min-w-0 sm:block">
                <span className="flex items-center gap-1.5">
                  <span className="block max-w-[180px] truncate text-sm font-semibold leading-tight">{displayName}</span>
                  <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', roleBadge.cls)}>
                    {roleBadge.label}
                  </span>
                </span>
                <span className="block max-w-[180px] truncate text-xs text-muted-foreground">{roleCaption}</span>
              </span>
            </div>
            <NotificationBell onNavigate={setTab} refreshKey={refreshKey} />
            <Button
              variant="outline"
              size="sm"
              className="h-10"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              aria-label={t('app.language')}
              title={t('app.language')}
            >
              <Languages className="h-4 w-4" />
              <span className="hidden md:inline">{t('app.language')}</span>
            </Button>
            <Button variant="outline" size="sm" className="h-10" onClick={() => setPwOpen(true)} aria-label={t('app.changePassword')}>
              <KeyRound className="h-4 w-4" />
              <span className="sr-only">{t('app.changePassword')}</span>
            </Button>
            <Button variant="outline" size="sm" className="h-10" onClick={signOut}>
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('app.signOut')}</span>
              <span className="sr-only">{t('app.signOut')}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:items-start">
        {/* Navigation — grouped sidebar on desktop, scrollable chips on mobile */}
        <nav aria-label={tr('Sections')} className="lg:sticky lg:top-24 lg:w-60 lg:shrink-0">
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {navGroups.flatMap((g) => g.items).map((item) => (
              <NavButton key={item.key} item={item} active={tab === item.key} onClick={() => setTab(item.key)} compact />
            ))}
          </div>
          <div className="hidden space-y-5 lg:block">
            {navGroups.map((group) => (
              <div key={group.title}>
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{group.title}</p>
                <div className="space-y-0.5">
                  {group.items.map((item) => (
                    <NavButton key={item.key} item={item} active={tab === item.key} onClick={() => setTab(item.key)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          {tab === 'hr' && role === 'HR' && <HRDashboard refreshKey={refreshKey} />}
          {tab === 'directory' && (role === 'HR' || role === 'ADMIN') && (
            <EmployeeDirectory sessionRole={role} selfEmployeeId={me?.id ?? null} refreshKey={refreshKey} onChanged={refreshAll} />
          )}
          {tab === 'settings' && role === 'ADMIN' && <AdminSettings onChanged={refreshAll} />}
          {tab === 'hr-goals' && role === 'HR' && <HRGoalPlans refreshKey={refreshKey} onChanged={refreshAll} />}
          {tab === 'reports' && role === 'HR' && <Reports refreshKey={refreshKey} />}
          {tab === 'audit' && (role === 'HR' || role === 'ADMIN') && <AuditLog refreshKey={refreshKey} />}
          {tab === 'corrections' && (role === 'HR' || role === 'ADMIN') && <Corrections refreshKey={refreshKey} onChanged={refreshAll} />}
          {tab === 'dev-manage' && (role === 'HR' || role === 'ADMIN') && <DevelopmentManage directory={directory} refreshKey={refreshKey} />}
          {isEmployeeLike && me && (
            <>
              {tab === 'self' && (
                <SelfAssessment me={me} directory={directory} onProfileCreated={onProfileCreated} refreshKey={refreshKey} />
              )}
              {tab === 'goals' && <GoalPlanning me={me} refreshKey={refreshKey} onPendingChange={setGoalApprovals} />}
              {tab === 'manager' && <ReviewInbox mode="SUPERVISOR" me={me} reviews={reviews} onChanged={refreshAll} />}
              {tab === 'subordinate' && <ReviewInbox mode="OTHERS" me={me} reviews={reviews} onChanged={refreshAll} />}
              {tab === 'feedback' && <FeedbackTab me={me} directory={directory} refreshKey={refreshKey} />}
              {tab === 'history' && <HistoryTab me={me} refreshKey={refreshKey} />}
              {tab === 'signoffs' && <SignOffs me={me} refreshKey={refreshKey} onChanged={refreshAll} />}
              {tab === 'team' && <TeamOverview refreshKey={refreshKey} />}
              {tab === 'development' && <MyDevelopment me={me} refreshKey={refreshKey} />}
            </>
          )}
        </div>
      </main>

      <footer className="mt-auto border-t bg-background">
        <div className="inara-stripe h-0.5 opacity-70" aria-hidden />
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <span>{t('app.footer')}</span>
          <span>{t('app.signedInAs', { email: session.email })}</span>
        </div>
      </footer>

      {/* Change password */}
      <Dialog open={pwOpen} onOpenChange={setPwOpen}>
      <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tr('Change my password')}</DialogTitle>
          <DialogDescription>{tr('Use at least 12 characters. Ask HR to reset it if you forget it.')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pw-current">{tr('Current password')}</Label>
              <Input id="pw-current" type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} autoComplete="current-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-new">{tr('New password')}</Label>
              <Input id="pw-new" type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-confirm">{tr('Confirm new password')}</Label>
              <Input id="pw-confirm" type="password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} autoComplete="new-password" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwOpen(false)}>
              {tr('Cancel')}
            </Button>
            <Button onClick={changePassword} disabled={pwSaving || !pwCurrent || !pwNew}>
              {pwSaving ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <KeyRound className="me-1.5 h-4 w-4" />}
              {tr('Change password')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}


type NavItem = { key: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }
type NavGroup = { title: string; items: NavItem[] }

function NavButton({ item, active, onClick, compact = false }: { item: NavItem; active: boolean; onClick: () => void; compact?: boolean }) {
  const Icon = item.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors',
        compact ? 'shrink-0 border px-3 py-1.5' : 'w-full px-3 py-2 text-start',
        active
          ? 'bg-brand-700 text-white' + (compact ? ' border-brand-700' : '')
          : 'text-foreground/80 hover:bg-muted hover:text-foreground' + (compact ? ' bg-card' : '')
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className={cn(!compact && 'flex-1 truncate', compact && 'whitespace-nowrap')}>{item.label}</span>
      {!!item.badge && item.badge > 0 && (
        <span
          className={cn(
            'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold',
            active ? 'bg-white text-brand-800' : 'bg-amber-400 text-amber-950'
          )}
        >
          {item.badge}
        </span>
      )}
    </button>
  )
}
