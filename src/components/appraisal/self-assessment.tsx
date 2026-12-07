'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, Lock, Target, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { plainLength } from '@/lib/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { FORM_SECTIONS, GOAL_STATUS_LABELS, GOAL_OPTIONS, RELATIONSHIP_LABELS, averageRatings, goalOptionLabel } from '@/lib/constants'
import type { Goal, PlannedGoal, Ratings, SectionComments } from '@/lib/constants'
import { cn } from '@/lib/utils'
import {
  EmptyState,
  GoalsTable,
  Initials,
  RelationshipBadge,
  ScorePill,
  SectionComparison,
  SectionEditor,
  StatusBadge,
  type CycleDTO,
  type EmployeeDTO,
} from './shared'
import { CloseoutSteps, DevPlanTable, RESPONSE_LABEL, type DevAction } from './signoffs'
import { PersonPicker } from './person-picker'
import { tr, trPeriod, localizedList } from '@/lib/i18n'

type StepKey = 'profile' | 'ratings' | 'goals' | 'submit'

const STEPS: { key: StepKey; title: string; caption: string }[] = localizedList([
  { key: 'profile', title: 'My Profile', caption: 'Your details and supervisor' },
  { key: 'ratings', title: 'Competencies', caption: 'All 27 form items + comments' },
  { key: 'goals', title: 'Goals & Summary', caption: 'Assess your approved goals' },
  { key: 'submit', title: 'Review & Sign', caption: 'Confirm and submit' },
], ['title', 'caption'])

type AppraisalState = {
  id: string
  period: string
  status: string
  selfRatings: Ratings
  selfComments: SectionComments
  goals: Goal[]
  employeeSummary: string | null
  signature: string | null
  managerSummary: string | null
  overallRating: number | null
  managerGoalRatings: Record<string, number> | null
  submittedAt: string | null
  completedAt: string | null
  supervisorSignedAt: string | null
  careerGoals: string | null
  developmentNeeds: string | null
  developmentPlan: DevAction[]
  discussionHeldAt: string | null
  discussionNotes: string | null
  employeeResponse: string | null
  employeeFinalComment: string | null
  employeeAcknowledgedAt: string | null
  nextLevelApproverName: string | null
  nextLevelApprovedAt: string | null
  finalScore: number | null
  reviews: {
    id: string
    relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE'
    status: string
    score: number | null
    ratings: Ratings | null
    comments: SectionComments | null
    completedAt: string | null
  }[]
}

type GoalPlanState = { status: string; goals: PlannedGoal[]; decidedByName: string | null; decidedAt: string | null }

export function SelfAssessment({
  me,
  directory,
  onProfileCreated,
  refreshKey,
}: {
  me: EmployeeDTO | null
  directory: EmployeeDTO[]
  onProfileCreated: (employee: EmployeeDTO) => void
  refreshKey: number
}) {
  const { toast } = useToast()
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(true)
  const [appraisal, setAppraisal] = useState<AppraisalState | null>(null)
  const [cycle, setCycle] = useState<CycleDTO | null>(null)
  const [goalPlan, setGoalPlan] = useState<GoalPlanState | null>(null)
  const [eligibility, setEligibility] = useState<{ eligible: boolean; reason: string | null } | null>(null)
  const [careerGoals, setCareerGoals] = useState('')
  const [developmentNeeds, setDevelopmentNeeds] = useState('')
  const lastIdentityRef = useRef<string | null>(null)

  // Step 1 — profile
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [position, setPosition] = useState('')
  const [department, setDepartment] = useState('')
  const [phone, setPhone] = useState('')
  const [hireDate, setHireDate] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [saving, setSaving] = useState(false)

  // Step 2 — the 27 competency items + a comment per section
  const [ratings, setRatings] = useState<Ratings>({})
  const [comments, setComments] = useState<SectionComments>({})

  // Step 3 — my rating of each approved goal, and the employee summary comment
  const [goalRatings, setGoalRatings] = useState<Record<string, number>>({})
  const [employeeSummary, setEmployeeSummary] = useState('')

  // Step 4 — signature
  const [signature, setSignature] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    if (!me) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await api<{
        appraisal: AppraisalState | null
        cycle: CycleDTO | null
        goalPlan: GoalPlanState | null
        eligibility: { eligible: boolean; reason: string | null }
      }>(
        `/api/appraisals?employeeId=${me.id}`
      )
      setAppraisal(res.appraisal)
      setCycle(res.cycle)
      setGoalPlan(res.goalPlan)
      setEligibility(res.eligibility)
      if (res.appraisal && res.appraisal.status === 'DRAFT') {
        setCareerGoals(res.appraisal.careerGoals ?? '')
        setDevelopmentNeeds(res.appraisal.developmentNeeds ?? '')
        setRatings(res.appraisal.selfRatings ?? {})
        setComments(res.appraisal.selfComments ?? {})
        setGoalRatings(
          Object.fromEntries((res.appraisal.goals ?? []).filter((g) => g.selfRating != null).map((g) => [g.id, g.selfRating as number]))
        )
        setEmployeeSummary(res.appraisal.employeeSummary ?? '')
      }
    } catch (err) {
      toast({ title: tr('Could not load your assessment'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [me, toast])

  useEffect(() => {
    // Pre-fill the profile step for the acting employee. When the identity
    // changes between existing employees (user switch), restart at step 1 —
    // but keep the current step right after this employee created a profile.
    const previousId = lastIdentityRef.current
    lastIdentityRef.current = me?.id ?? null
    if (me) {
      setFullName(me.fullName)
      setEmail(me.email)
      setPosition(me.position)
      setDepartment(me.department)
      setPhone(me.phone ?? '')
      setHireDate(me.hireDate ? new Date(me.hireDate).toISOString().slice(0, 10) : '')
      setSupervisorId(me.supervisorId ?? '')
    } else {
      setFullName('')
      setEmail('')
      setPosition('')
      setDepartment('')
      setPhone('')
      setHireDate('')
      setSupervisorId('')
    }
    if (!me || (previousId != null && previousId !== me.id)) setStep(0)
    load()
  }, [me, load, refreshKey])

  const supervisorOptions = useMemo(() => directory.filter((e) => e.id !== me?.id), [directory, me])
  const allRated = FORM_SECTIONS.every((s) => s.items.every((i) => typeof ratings[i.key] === 'number'))
  const ratedCount = FORM_SECTIONS.reduce((n, s) => n + s.items.filter((i) => typeof ratings[i.key] === 'number').length, 0)
  const goalsApproved = goalPlan?.status === 'APPROVED' && goalPlan.goals.length > 0
  const goals: Goal[] = goalsApproved ? goalPlan.goals.map((g) => ({ ...g, selfRating: goalRatings[g.id] ?? null })) : []
  const goalsValid = goalsApproved && goals.every((g) => g.selfRating != null)

  function rate(itemKey: string, value: number) {
    setRatings((r) => ({ ...r, [itemKey]: value }))
  }
  function comment(sectionKey: string, value: string) {
    setComments((c) => ({ ...c, [sectionKey]: value }))
  }

  async function saveProfile() {
    if (!me) return
    setSaving(true)
    try {
      // Name, email, position and department are owned by HR (the directory);
      // employees self-manage contact details and their reporting line.
      const res = await api<{ employee: EmployeeDTO }>('/api/employees', {
        method: 'PATCH',
        body: JSON.stringify({ id: me.id, phone: phone.trim(), hireDate: hireDate || null, supervisorId }),
      })
      onProfileCreated(res.employee)
      toast({ title: tr('Profile updated'), description: tr('Your contact details and supervisor have been saved.') })
      setStep(1)
    } catch (err) {
      toast({ title: tr('Could not save your profile'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  async function saveDraft(nextStep: number) {
    if (!me) return
    try {
      await api('/api/appraisals', {
        method: 'POST',
        body: JSON.stringify({ employeeId: me.id, selfRatings: ratings, selfComments: comments, goalSelfRatings: goalRatings, employeeSummary, careerGoals, developmentNeeds }),
      })
    } catch {
      /* drafts are best-effort */
    }
    setStep(nextStep)
  }

  async function submitAssessment() {
    if (!me) return
    setSubmitting(true)
    try {
      const res = await api<{ routedTo: { relationship: string; relationshipLabel: string }[]; notApplicable: string[] }>(
        '/api/appraisals/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            employeeId: me.id,
            selfRatings: ratings,
            selfComments: comments,
            goalSelfRatings: goalRatings,
            employeeSummary,
            careerGoals,
            developmentNeeds,
            signature,
          }),
        }
      )
      toast({
        title: tr('Self-assessment submitted'),
        description: tr('Routed to your {map} reviewers. Their identities and feedback stay confidential.', { map: res.routedTo.map((r) => (RELATIONSHIP_LABELS[r.relationship] ?? r.relationshipLabel).toLowerCase()).join(tr(', ')) }),
      })
      await load()
    } catch (err) {
      toast({ title: tr('Could not submit'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    )
  }

  // Submitted or completed — show the live 360° status instead of the wizard.
  if (appraisal && appraisal.status !== 'DRAFT') {
    return <SubmittedView appraisal={appraisal} onChanged={load} />
  }

  if (!me) {
    return (
      <EmptyState
        icon={<UserRound />}
        title={tr('Activate your account first')}
        description={tr('Search your name in the HR employee directory from the “First time” tab on the sign-in screen, then continue here.')}
      />
    )
  }

  if (!cycle) {
    return (
      <EmptyState
        icon={<CalendarClock />}
        title={tr('No appraisal is open right now')}
        description={tr('Appraisals happen twice a year — H1 (1 Jan – 30 Jun) and H2 (1 Jul – 31 Dec). HR opens each one at the end of the period. Meanwhile, plan your goals for the coming six months in the Goals tab.')}
      />
    )
  }

  if (eligibility && !eligibility.eligible) {
    return (
      <EmptyState
        icon={<CalendarClock />}
        title={tr('You are not appraised in {x}', { x: trPeriod(cycle.label.split(' · ')[0]) })}
        description={eligibility.reason ?? tr('Contact HR if you think this is wrong.')}
      />
    )
  }

  const current = STEPS[step]

  return (
    <div className="space-y-5">
      {/* Step indicator — all steps on one page */}
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label={tr('Assessment steps')}>
        {STEPS.map((s, i) => {
          const done = i < step
          const active = i === step
          return (
            <li
              key={s.key}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5 transition-colors',
                active && 'border-brand-600 ring-1 ring-brand-600',
                !active && done && 'border-emerald-200 bg-emerald-50/60'
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  done ? 'bg-emerald-600 text-white' : active ? 'bg-brand-700 text-white' : 'bg-muted text-muted-foreground'
                )}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold leading-tight">{s.title}</span>
                <span className="hidden truncate text-xs text-muted-foreground sm:block">{s.caption}</span>
              </span>
            </li>
          )
        })}
      </ol>

      <Card>
        <CardContent className="p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                {tr('Step {x} of 4 — {title}', { x: step + 1, title: current.title })}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {tr('360° Performance Appraisal · Appraisal period: {label}', { label: trPeriod(cycle.label) })}
                {cycle.selfAssessmentDeadline && (
                  <span
                    className={cn(
                      'ms-2 rounded-full px-2 py-0.5 text-xs font-medium',
                      new Date(cycle.selfAssessmentDeadline) < new Date() ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                    )}
                  >
                    {new Date(cycle.selfAssessmentDeadline) < new Date() ? tr('Overdue — was due ') : tr('Due ')}
                    {formatDate(cycle.selfAssessmentDeadline)}
                  </span>
                )}
              </p>
            </div>
            {!me && <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800">{tr('Profile pending')}</span>}
          </div>

          {/* -------------------------------- Step 1 — profile -------------------------------- */}
          {current.key === 'profile' && (
            <div className="space-y-5">
              <p className="text-sm text-muted-foreground">
                {tr('Confirm your profile and identify your supervisor. Your name, work email, position and department come from the HR-managed employee directory — contact HR to correct them. When you submit the completed form, it goes at the same time to your supervisor, one colleague who reports to the same supervisor, and one of your direct reports.')}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="fullName">{tr('Employee name')}</Label>
                  <Input id="fullName" value={fullName} disabled autoComplete="name" aria-describedby="hr-managed-hint" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">{tr('Work email')}</Label>
                  <Input id="email" type="email" value={email} disabled autoComplete="email" aria-describedby="hr-managed-hint" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="position">{tr('Position')}</Label>
                  <Input id="position" value={position} disabled aria-describedby="hr-managed-hint" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="department">{tr('Department')}</Label>
                  <Input id="department" value={department} disabled aria-describedby="hr-managed-hint" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">{tr('Phone (optional)')}</Label>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+961 …" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="hireDate">{tr('Hire date')}</Label>
                  <Input id="hireDate" type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="supervisor">{tr('Identify your supervisor *')}</Label>
                  <PersonPicker
                    id="supervisor"
                    people={supervisorOptions}
                    value={supervisorId}
                    onChange={setSupervisorId}
                    placeholder={tr('Who do you report to?')}
                  />
                  <p className="text-xs text-muted-foreground" id="hr-managed-hint">
                    {tr('Your submitted form is routed to your supervisor for the manager review. HR can correct any directory field for you.')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  onClick={saveProfile}
                  disabled={saving || !supervisorId}
                >
                  {saving ? tr('Saving…') : tr('Save & continue')}
                  <ChevronRight className="ms-1 h-4 w-4 rtl:rotate-180" />
                </Button>
              </div>
            </div>
          )}

          {/* ------------------------- Step 2 — the 27 competency items ------------------------- */}
          {current.key === 'ratings' && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{tr('Rating definitions')}</p>
                <p className="mt-1">
                  {tr('5 = Exceptional · 4 = Exceeds Expectations · 3 = Meets Expectations · 2 = Below Expectations · 1 = Needs Improvement')}
                </p>
                <p className="mt-1">{tr('N/A = not applicable to this employee (counts as 3).')}</p>
                <p className="mt-1">
                  {tr('Rated')} <span className="font-semibold text-foreground">{ratedCount}/27</span> {tr('items — every item is required before you can continue.')}
                </p>
              </div>
              {FORM_SECTIONS.map((section, i) => (
                <SectionEditor
                  key={section.key}
                  sectionKey={section.key}
                  index={i + 1}
                  ratings={ratings}
                  comments={comments}
                  onRate={rate}
                  onComment={comment}
                />
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="outline" onClick={() => setStep(0)}>
                  <ChevronLeft className="me-1 h-4 w-4 rtl:rotate-180" /> {tr('Back')}
                </Button>
                <Button disabled={!allRated} onClick={() => saveDraft(2)}>
                  {tr('Continue')} <ChevronRight className="ms-1 h-4 w-4 rtl:rotate-180" />
                </Button>
              </div>
            </div>
          )}

          {/* ---------------------- Step 3 — goals & employee summary ---------------------- */}
          {current.key === 'goals' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-bold">{tr('Goals and performance objectives')}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {tr('These are the goals you planned for this period and your supervisor approved. They are locked — assess how far you achieved each one.')}
                </p>
              </div>
              {!goalsApproved ? (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <Target className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      {goalPlan ? tr('Your goal plan is: {x}', { x: GOAL_STATUS_LABELS[goalPlan.status] ?? goalPlan.status }) : tr('You have no goal plan for this period')}
                    </p>
                    <p className="mt-0.5">
                      {goalPlan?.status === 'SUBMITTED'
                        ? tr('Ask your supervisor to approve your goals in their Goals tab. You can submit this appraisal once they are approved.')
                        : tr('Plan your goals in the Goals tab and submit them to your supervisor. You can submit this appraisal once they are approved.')}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4">
                  {goals.map((g, i) => (
                    <div key={g.id} className="rounded-xl border p-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{tr('Goal {x}', { x: i + 1 })}</p>
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Lock className="h-3 w-3" /> {tr('Approved')}{goalPlan?.decidedByName ? ` by ${goalPlan.decidedByName}` : ''}
                        </span>
                      </div>
                      <RichText value={g.description} className="text-sm" />
                      <div className="mt-2 text-xs text-muted-foreground">
                        <p className="font-medium text-foreground">{tr('Measured by:')}</p>
                        <RichText value={g.measurement} />
                      </div>
                      <div className="mt-3 space-y-1.5">
                        <Label className="text-xs">{tr('Self-assessment of this goal *')}</Label>
                        <div className="flex flex-wrap gap-1.5">
                          {GOAL_OPTIONS.map((o) => (
                            <button
                              key={o.value}
                              type="button"
                              title={o.description}
                              aria-pressed={g.selfRating === o.value}
                              onClick={() => setGoalRatings((r) => ({ ...r, [g.id]: o.value }))}
                              className={cn(
                                'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                                g.selfRating === o.value
                                  ? 'border-brand-700 bg-brand-700 text-white'
                                  : 'border-border bg-card text-muted-foreground hover:border-brand-600 hover:text-brand-700'
                              )}
                            >
                              {o.label} · {o.short}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="careerGoals">{tr('Career goals (optional)')}</Label>
                  <RichTextEditor
                    id="careerGoals"
                    rows={2}
                    value={careerGoals}
                    onChange={setCareerGoals}
                    className="bg-background"
                    placeholder={tr('Where would you like to grow in the next 1–2 years?')}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="developmentNeeds">{tr('Development needs (optional)')}</Label>
                  <RichTextEditor
                    id="developmentNeeds"
                    rows={2}
                    value={developmentNeeds}
                    onChange={setDevelopmentNeeds}
                    className="bg-background"
                    placeholder={tr('Skills, training or support that would help you.')}
                  />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {tr('Your supervisor uses these to agree development actions with you at the appraisal discussion.')}
                </p>
              </div>
              <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
                <Label htmlFor="employeeSummary">{tr('Employee summary comment')}</Label>
                <RichTextEditor
                  id="employeeSummary"
                  value={employeeSummary}
                  onChange={setEmployeeSummary}
                  className="bg-background"
                  rows={3}
                  placeholder={tr('Summarize your performance this period for the reviewers and HR.')}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  <ChevronLeft className="me-1 h-4 w-4 rtl:rotate-180" /> {tr('Back')}
                </Button>
                <Button disabled={!goalsValid} onClick={() => saveDraft(3)}>
                  {tr('Continue')} <ChevronRight className="ms-1 h-4 w-4 rtl:rotate-180" />
                </Button>
              </div>
            </div>
          )}

          {/* ------------------------- Step 4 — review, sign & submit ------------------------- */}
          {current.key === 'submit' && (
            <div className="space-y-5">
              <div className="rounded-xl border bg-muted/40 p-4">
                <div className="flex items-start gap-3">
                  <Initials name={fullName || 'New Employee'} size="lg" />
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold">{fullName || '—'}</p>
                    <p className="text-muted-foreground">
                      {position || '—'} · {department || '—'}
                    </p>
                    <p className="text-muted-foreground">{tr('Supervisor: {x}', { x: directory.find((e) => e.id === supervisorId)?.fullName ?? '—' })}</p>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">{tr('Your competency ratings by section')}</h3>
                <SectionComparison perspectives={[{ label: tr('Self'), ratings }]} />
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">{tr('Your goals and self-assessment')}</h3>
                <GoalsTable goals={goals} />
              </div>

              {plainLength(employeeSummary) > 0 && (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Employee summary comment')}</p>
                  <RichText value={employeeSummary} />
                </div>
              )}

              <p className="rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-900">
                {tr('On submit, your complete form is routed at the same time to your supervisor, one colleague who reports to the same supervisor, and one of your direct reports. When all reviews are in, the weighted final result goes to the HR dashboard with a proposed salary raise.')}
              </p>

              <div className="space-y-2">
                <Label htmlFor="signature">{tr('Type your full name to sign *')}</Label>
                <Input id="signature" value={signature} onChange={(e) => setSignature(e.target.value)} placeholder={fullName} />
                <p className="text-xs text-muted-foreground">
                  {tr('Signature date: {x} — the signature indicates the assessment has been reviewed; final results are discussed with your supervisor.', { x: formatDate(new Date()) })}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="outline" onClick={() => setStep(2)}>
                  <ChevronLeft className="me-1 h-4 w-4 rtl:rotate-180" /> {tr('Back')}
                </Button>
                <Button disabled={signature.trim().length < 2 || submitting} onClick={submitAssessment}>
                  {submitting ? tr('Submitting…') : tr('Sign & submit')}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------
// Status view after submission — live progress of the three reviewers.
// Reviewer identities stay confidential (shown by relationship only).
// ------------------------------------------------------------------
function SubmittedView({ appraisal, onChanged }: { appraisal: AppraisalState; onChanged: () => void }) {
  const done = appraisal.reviews.filter((r) => r.status === 'COMPLETED').length
  const total = appraisal.reviews.length
  const complete = appraisal.status === 'COMPLETED'
  const selfScore = averageRatings(appraisal.selfRatings)
  const goalsWithManager = appraisal.goals.map((g) => ({
    ...g,
    managerRating: g.managerRating ?? appraisal.managerGoalRatings?.[g.id] ?? null,
  }))

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight">{trPeriod(appraisal.period)}</h2>
                <StatusBadge status={appraisal.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {tr('Submitted {submittedAt} · Self-assessment score{x}', { submittedAt: formatDate(appraisal.submittedAt), x: ' ' })}
                <span className="font-semibold">{selfScore?.toFixed(2)}</span>/5
              </p>
            </div>
            {complete && appraisal.finalScore != null && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{tr('Final score')}</p>
                <p className="text-2xl font-bold text-emerald-800">{appraisal.finalScore.toFixed(2)}</p>
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{tr('360° review progress')}</span>
              <span>
                {tr('{done}/{total} reviews completed', { done: done, total: total })}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-brand-700 transition-all" style={{ width: total ? `${(done / total) * 100}%` : '0%' }} />
            </div>
          </div>

          <ul className="mt-5 grid gap-3 sm:grid-cols-3">
            {appraisal.reviews.map((r) => (
              <li key={r.id} className="rounded-xl border bg-card p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <RelationshipBadge relationship={r.relationship} />
                  {r.status === 'COMPLETED' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label={tr('Completed')} />
                  ) : (
                    <CircleDashed className="h-5 w-5 text-amber-500" aria-label={tr('Pending')} />
                  )}
                </div>
                <p className="text-sm font-semibold">
                  {r.relationship === 'SUPERVISOR' ? tr('Your supervisor') : r.relationship === 'PEER' ? tr('A colleague of yours') : tr('One of your direct reports')}
                </p>
                <p className="text-xs text-muted-foreground">{tr('Reviewer identity is confidential')}</p>
                {r.score != null && (
                  <div className="mt-2">
                    <ScorePill score={r.score} label={tr("score")} />
                  </div>
                )}
              </li>
            ))}
          </ul>

          {appraisal.reviews.length < 3 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {appraisal.reviews.find((r) => r.relationship === 'PEER')
                ? ''
                : tr('No colleague shares your supervisor — the peer review is not applicable. ')}
              {appraisal.reviews.find((r) => r.relationship === 'SUPERVISEE')
                ? ''
                : tr('You have no direct reports — the upward review is not applicable. ')}
              {tr('The final score is re-weighted across the available perspectives.')}
            </p>
          )}

          {complete && (
            <div className="mt-6 space-y-4 border-t pt-5">
              <div>
                <h3 className="mb-2 text-sm font-semibold">{tr('Goals — self and manager assessment')}</h3>
                <GoalsTable goals={goalsWithManager} showManager />
              </div>
              {appraisal.overallRating != null && (
                <p className="text-sm">
                  <span className="font-semibold">{tr('Overall rating:')} </span>
                  {goalOptionLabel(appraisal.overallRating)}
                </p>
              )}
              {appraisal.managerSummary && (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Manager summary comment')}</p>
                  <RichText value={appraisal.managerSummary} />
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {complete && <CloseoutCard appraisal={appraisal} onChanged={onChanged} />}

      {complete && (
        <Card>
          <CardContent className="space-y-4 p-5 sm:p-6">
            <h3 className="text-sm font-semibold">{tr('Section scores — every perspective')}</h3>
            <SectionComparison
              perspectives={[
                { label: tr('Self'), ratings: appraisal.selfRatings },
                ...appraisal.reviews.map((r) => ({
                  label: r.relationship === 'SUPERVISOR' ? tr('Supervisor') : r.relationship === 'PEER' ? tr('Colleague') : tr('Upward'),
                  ratings: r.ratings,
                })),
              ]}
            />
            <p className="text-xs text-muted-foreground">
              {tr('Reviewer identities stay confidential — scores are shown by relationship. The full completed form with all comments is available in the History tab.')}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// After the result: the discussion, my acknowledgement and the final sign-off.
function CloseoutCard({ appraisal: a, onChanged }: { appraisal: AppraisalState; onChanged: () => void }) {
  const { toast } = useToast()
  const [response, setResponse] = useState<'AGREE' | 'PARTLY' | 'DISAGREE' | ''>('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  async function acknowledge() {
    setBusy(true)
    try {
      await api('/api/signoffs', { method: 'POST', body: JSON.stringify({ appraisalId: a.id, action: 'acknowledge', response, comment }) })
      toast({ title: tr('Appraisal acknowledged'), description: tr('It now goes to the next-level supervisor for the final sign-off.') })
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not acknowledge'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className={!a.discussionHeldAt || a.employeeAcknowledgedAt ? undefined : 'border-amber-300'}>
      <CardContent className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{tr('Discussion & sign-off')}</h3>
          <CloseoutSteps a={a} />
        </div>
        {!a.discussionHeldAt ? (
          <p className="text-sm text-muted-foreground">{tr('Your supervisor will meet you to discuss the result and agree development actions.')}</p>
        ) : (
          <>
            <div className="rounded-lg border p-3 text-sm">
              <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Discussion summary — {discussionHeldAt}', { discussionHeldAt: formatDate(a.discussionHeldAt) })}</p>
              <RichText value={a.discussionNotes} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">{tr('Agreed development plan')}</p>
              <DevPlanTable plan={a.developmentPlan} />
            </div>
          </>
        )}
        {a.discussionHeldAt && !a.employeeAcknowledgedAt && (
          <div className="space-y-3 rounded-lg bg-muted/40 p-4">
            <p className="text-sm font-medium">{tr('Do you agree with your appraisal?')}</p>
            <div className="flex flex-wrap gap-2">
              {(['AGREE', 'PARTLY', 'DISAGREE'] as const).map((r) => (
                <Button key={r} type="button" size="sm" variant={response === r ? 'default' : 'outline'} onClick={() => setResponse(r)}>
                  {r === 'AGREE' ? tr('I agree') : r === 'PARTLY' ? tr('I partly agree') : tr('I disagree')}
                </Button>
              ))}
            </div>
            <RichTextEditor
              rows={2}
              value={comment}
              onChange={setComment}
              className="bg-background"
              placeholder={response && response !== 'AGREE' ? tr('Explain what you disagree with (required) — HR will see this.') : tr('Your comments (optional)')}
            />
            <p className="text-xs text-muted-foreground">
              {tr('Acknowledging confirms the appraisal was discussed with you; it does not mean you agree. Disagreements are sent to HR.')}
            </p>
            <div className="flex justify-end">
              <Button disabled={busy || !response || (response !== 'AGREE' && plainLength(comment) === 0)} onClick={acknowledge}>
                {tr('Acknowledge')}
              </Button>
            </div>
          </div>
        )}
        {a.employeeAcknowledgedAt && (
          <div className="space-y-1 text-sm">
            <p>
              {tr('You responded:')} <span className="font-semibold">{RESPONSE_LABEL[a.employeeResponse ?? ''] ?? '—'}</span>
              {a.nextLevelApprovedAt
                ? tr(' · Signed off by {nextLevelApproverName} on {nextLevelApprovedAt}.', { nextLevelApproverName: a.nextLevelApproverName, nextLevelApprovedAt: formatDate(a.nextLevelApprovedAt) })
                : tr(' · Waiting for the next-level sign-off.')}
            </p>
            {a.employeeFinalComment && <RichText value={a.employeeFinalComment} className="border-s-2 ps-3 text-muted-foreground" />}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
