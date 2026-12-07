'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlarmClock, Banknote, BellRing, CheckCircle2, ClipboardList, Download, Hourglass, Printer, ShieldCheck, SkipForward, TrendingUp, UserRound, UserRoundCog, UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useToast } from '@/hooks/use-toast'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, formatDate } from '@/lib/client'
import { goalOptionLabel, timeSpentLabel } from '@/lib/constants'
import type { Goal, Ratings, SectionComments } from '@/lib/constants'
import { cn } from '@/lib/utils'
import {
  EmptyState,
  GoalsTable,
  Initials,
  RelationshipBadge,
  ScorePill,
  SectionComparison,
  SectionCommentList,
  StatusBadge,
  type EmployeeDTO,
} from './shared'
import { CyclesPanel } from './cycles-panel'
import { CloseoutSteps, DevPlanTable, RESPONSE_LABEL, type DevAction } from './signoffs'
import { downloadCsv } from './reports'
import { printAppraisal } from './print-report'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PersonPicker } from './person-picker'
import { tr, trPeriod } from '@/lib/i18n'
import { RichText } from '@/components/ui/rich-text'

type HRReview = {
  id: string
  reviewerId: string
  assignedAt: string
  relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE'
  reviewerName: string
  reviewerActive: boolean
  overdue: boolean
  status: string
  timeSpent: string | null
  score: number | null
  ratings: Ratings
  comments: SectionComments
  completedAt: string | null
}

type HRRow = {
  id: string
  period: string
  status: string
  employee: EmployeeDTO
  selfScore: number | null
  selfRatings: Ratings
  selfComments: SectionComments
  goals: Goal[]
  employeeSummary: string | null
  signature: string | null
  managerSummary: string | null
  overallRating: number | null
  managerSignature: string | null
  managerSignedAt: string | null
  nextLevelSupervisorName: string | null
  reviews: HRReview[]
  finalScore: number | null
  proposedRaise: number | null
  submittedAt: string | null
  completedAt: string | null
  salary: number | null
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
  approvedRaise: number | null
  raiseStatus: string | null
  raiseNote: string | null
  raiseDecidedBy: string | null
  raiseDecidedAt: string | null
}

type HRData = {
  employees: EmployeeDTO[]
  appraisals: HRRow[]
  currentPeriod: string | null
  stats: {
    totalEmployees: number
    inProgress: number
    completed: number
    notStarted: number
    avgFinalScore: number | null
    avgProposedRaise: number | null
    raiseBudgetMonthly: number
    raisesUndecided: number
    overdueReviews: number
    reviewsOnLeavers: number
  }
  scoring: { weights: { supervisor: number; peer: number; supervisee: number; self: number }; maxRaise: number }
  notStartedEmployees: EmployeeDTO[]
  notEligibleEmployees: (EmployeeDTO & { reason: string })[]
}

const RELATIONSHIP_ORDER: Record<string, number> = { SUPERVISOR: 0, PEER: 1, SUPERVISEE: 2 }

const DAY_MS = 24 * 60 * 60 * 1000
const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS))
// Reviews waiting longer than this are highlighted for HR follow-up.
const OVERDUE_DAYS = 14

function waitingLabel(days: number) {
  return days === 0 ? tr('assigned today') : days === 1 ? tr('waiting 1 day') : tr('waiting {days} days', { days })
}

export function HRDashboard({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast()
  const [data, setData] = useState<HRData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'ALL' | 'SUBMITTED' | 'COMPLETED'>('ALL')
  const [detailId, setDetailId] = useState<string | null>(null)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api<HRData>('/api/hr')
      setData(res)
      setError(null)
    } catch (err) {
      setError((err as Error).message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const rows = useMemo(() => {
    if (!data) return []
    // The API returns appraisals newest cycle first; keep that order between periods.
    const cycleOrder = new Map<string, number>()
    data.appraisals.forEach((a) => {
      if (!cycleOrder.has(a.period)) cycleOrder.set(a.period, cycleOrder.size)
    })
    const filtered = data.appraisals.filter((r) => (filter === 'ALL' ? true : r.status === filter))
    return [...filtered].sort((a, b) => {
      if (a.period !== b.period) return (cycleOrder.get(a.period) ?? 0) - (cycleOrder.get(b.period) ?? 0)
      if (a.status !== b.status) return a.status === 'COMPLETED' ? -1 : 1
      return a.employee.fullName.localeCompare(b.employee.fullName)
    })
  }, [data, filter])

  if (loading) return <div className="h-48 animate-pulse rounded-xl bg-muted" />

  if (error) {
    return <EmptyState icon={<UserRound />} title={tr('HR dashboard unavailable')} description={error} />
  }

  if (!data) return null

  const detail = detailId ? (data.appraisals.find((a) => a.id === detailId) ?? null) : null
  const stats = data.stats
  const statCards = [
    { label: tr('Employees'), value: stats.totalEmployees, icon: <UserRound className="h-4 w-4" /> },
    { label: tr('In 360° review'), value: stats.inProgress, icon: <Hourglass className="h-4 w-4" /> },
    { label: tr('Completed'), value: stats.completed, icon: <CheckCircle2 className="h-4 w-4" /> },
    { label: tr('Not started'), value: stats.notStarted, icon: <ClipboardList className="h-4 w-4" /> },
    { label: tr('Avg final score'), value: stats.avgFinalScore != null ? `${stats.avgFinalScore.toFixed(2)} / 5` : '—', icon: <TrendingUp className="h-4 w-4" /> },
    { label: tr('Avg proposed raise'), value: stats.avgProposedRaise != null ? `${stats.avgProposedRaise.toFixed(1)} %` : '—', icon: <Banknote className="h-4 w-4" /> },
    { label: tr('Overdue reviews'), value: stats.overdueReviews, icon: <AlarmClock className="h-4 w-4" />, alert: stats.overdueReviews > 0 },
    { label: tr('Reviews with leavers'), value: stats.reviewsOnLeavers, icon: <UserX className="h-4 w-4" />, alert: stats.reviewsOnLeavers > 0 },
    {
      label: tr('Raise budget / month'),
      value: stats.raiseBudgetMonthly.toLocaleString('en-US', { maximumFractionDigits: 0 }),
      icon: <Banknote className="h-4 w-4" />,
      hint: stats.raisesUndecided ? tr('{raisesUndecided} undecided (counted at proposal)', { raisesUndecided: stats.raisesUndecided }) : tr('all decided'),
    },
  ]
  const exportQuery = data.currentPeriod ? `?period=${encodeURIComponent(data.currentPeriod)}` : ''
  async function sendReminders() {
    try {
      const res = await api<{ sent: number }>('/api/hr/reminders', { method: 'POST' })
      toast({ title: res.sent ? tr('{sent} reminder(s) sent', { sent: res.sent }) : tr('No reminders needed'), description: tr('People get at most one reminder per item each week.') })
    } catch (err) {
      toast({ title: tr('Could not send reminders'), description: (err as Error).message, variant: 'destructive' })
    }
  }
  async function exportCsv(type: 'results' | 'payroll') {
    try {
      await downloadCsv(`/api/hr/export${exportQuery}${type === 'payroll' ? `${exportQuery ? '&' : '?'}type=payroll` : ''}`, `${type}.csv`)
    } catch (err) {
      toast({ title: tr('Export failed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <ShieldCheck className="h-5 w-5 text-brand-700" />
            {tr('HR Dashboard —')} {data.currentPeriod ? trPeriod(data.currentPeriod) : tr('no cycle yet')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr('Confidential to HR: the final appraisals of all staff — the complete 360° form per employee, the weighted final score and the automated salary-raise proposal. Weights: supervisor {supervisor}%, colleague{x}{peer}%, upward {supervisee}%, self {self}% — re-normalized when a perspective is not applicable. Click any row for the full appraisal.', { supervisor: data.scoring.weights.supervisor, x: ' ', peer: data.scoring.weights.peer, supervisee: data.scoring.weights.supervisee, self: data.scoring.weights.self })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={sendReminders}>
            <BellRing className="me-1.5 h-4 w-4" /> {tr('Send reminders')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportCsv('results')}>
            <Download className="me-1.5 h-4 w-4" /> {tr('Results CSV')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportCsv('payroll')}>
            <Download className="me-1.5 h-4 w-4" /> {tr('Payroll CSV')}
          </Button>
        </div>
      </div>

      <CyclesPanel onChanged={() => load(true)} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {statCards.map((s) => (
          <Card key={s.label} className={cn('alert' in s && s.alert && 'border-red-300 bg-red-50/50')}>
            <CardContent className="p-4">
              <div className={cn('mb-1 flex items-center gap-1.5 text-muted-foreground', 'alert' in s && s.alert && 'text-red-700')}>
                {s.icon}
                <span className="text-xs font-medium">{s.label}</span>
              </div>
              <p className="text-xl font-bold tabular-nums"><bdi dir="ltr">{s.value}</bdi></p>
              {'hint' in s && s.hint && <p className="text-[11px] text-muted-foreground">{s.hint}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['ALL', 'SUBMITTED', 'COMPLETED'] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)}>
            {f === 'ALL' ? tr('All appraisals') : f === 'SUBMITTED' ? tr('In review') : tr('Completed')}
          </Button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={tr('No appraisals in this view')}
          description={tr('Change the filter, or wait for employees to submit their self-assessments.')}
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('Employee')}</TableHead>
                  <TableHead className="hidden xl:table-cell">{tr('Department')}</TableHead>
                  <TableHead>{tr('Period')}</TableHead>
                  <TableHead className="text-center">{tr('Self')}</TableHead>
                  <TableHead className="hidden text-center sm:table-cell">{tr('Supervisor')}</TableHead>
                  <TableHead className="hidden text-center sm:table-cell">{tr('Colleague')}</TableHead>
                  <TableHead className="hidden text-center md:table-cell">{tr('Upward')}</TableHead>
                  <TableHead className="text-center">{tr('Final')}</TableHead>
                  <TableHead className="text-center">{tr('Raise')}</TableHead>
                  <TableHead className="hidden text-center lg:table-cell">{tr('Overall')}</TableHead>
                  <TableHead className="hidden lg:table-cell">{tr('Status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const sup = r.reviews.find((x) => x.relationship === 'SUPERVISOR')
                  const peer = r.reviews.find((x) => x.relationship === 'PEER')
                  const up = r.reviews.find((x) => x.relationship === 'SUPERVISEE')
                  return (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => setDetailId(r.id)}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Initials name={r.employee.fullName} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{r.employee.fullName}</p>
                            <p className="truncate text-xs text-muted-foreground">{r.employee.position}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground xl:table-cell">{r.employee.department}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm" title={trPeriod(r.period)}>{trPeriod(r.period.split(' · ')[0])}</TableCell>
                      <TableCell className="text-center"><ScorePill score={r.selfScore} /></TableCell>
                      <TableCell className="hidden text-center sm:table-cell"><ScorePill score={sup?.score ?? null} /></TableCell>
                      <TableCell className="hidden text-center sm:table-cell"><ScorePill score={peer?.score ?? null} /></TableCell>
                      <TableCell className="hidden text-center md:table-cell"><ScorePill score={up?.score ?? null} /></TableCell>
                      <TableCell className="text-center font-semibold">{r.finalScore != null ? r.finalScore.toFixed(2) : '—'}</TableCell>
                      <TableCell className="text-center">
                        {r.raiseStatus ? (
                          <span
                            title={tr('{toLowerCase} · proposed {proposedRaise}%', { toLowerCase: tr(r.raiseStatus.charAt(0) + r.raiseStatus.slice(1).toLowerCase()), proposedRaise: r.proposedRaise })}
                            className={cn(
                              'inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold',
                              r.raiseStatus === 'DEFERRED' ? 'bg-stone-200 text-stone-700' : 'bg-emerald-600 text-white'
                            )}
                          >
                            {r.raiseStatus === 'DEFERRED' ? tr('Deferred') : `+${r.approvedRaise}%`} ✓
                          </span>
                        ) : r.proposedRaise != null ? (
                          <span title={tr('Proposed — not decided yet')} className="inline-flex rounded-full border border-emerald-600 px-2.5 py-0.5 text-xs font-bold text-emerald-700">+{r.proposedRaise}%</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-center text-xs md:table-cell">{r.overallRating != null ? goalOptionLabel(r.overallRating).split('—')[0].trim() : '—'}</TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <StatusBadge status={r.status} />
                        {(() => {
                          const pending = r.status === 'SUBMITTED' ? r.reviews.filter((x) => x.status === 'PENDING') : []
                          if (r.status === 'COMPLETED' && !r.nextLevelApprovedAt)
                            return <p className="mt-1 text-xs text-brand-700">{!r.discussionHeldAt ? tr('Awaiting discussion') : !r.employeeAcknowledgedAt ? tr('Awaiting acknowledgement') : tr('Awaiting sign-off')}</p>
                          if (pending.length === 0) return null
                          const flagged = pending.some((x) => x.overdue || !x.reviewerActive)
                          if (flagged)
                            return (
                              <p className="mt-1 text-xs font-medium text-red-600">
                                {pending.some((x) => !x.reviewerActive) ? tr('Reviewer has left') : tr('Overdue')} {tr('· {pending} pending', { pending: pending.length })}
                              </p>
                            )
                          const oldest = Math.max(...pending.map((x) => daysSince(x.assignedAt)))
                          return (
                            <p className={cn('mt-1 text-xs', oldest >= OVERDUE_DAYS ? 'font-medium text-red-600' : 'text-muted-foreground')}>
                              {tr('{pending} pending · {oldest}d', { pending: pending.length, oldest: oldest })}
                            </p>
                          )
                        })()}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {data.notEligibleEmployees.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {tr('Not appraised this cycle (joined too recently):{x}', { x: ' ' })}
          <span className="font-medium text-foreground">{data.notEligibleEmployees.map((e) => e.fullName).join(', ')}</span>
        </p>
      )}
      {data.notStartedEmployees.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {tr('Not started this cycle:')} <span className="font-medium text-foreground">{data.notStartedEmployees.map((e) => e.fullName).join(', ')}</span>
        </p>
      )}

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-h-[92vh] sm:max-w-3xl">
          {detail && <HRDetail row={detail} maxRaise={data.scoring.maxRaise} onChanged={() => load(true)} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ------------------------------------------------------------------
// The complete final appraisal of one employee, assembled from the
// self-assessment form and all three 360° reviews. HR sees reviewer
// identities; the employee-facing views keep them confidential.
// ------------------------------------------------------------------
function HRDetail({ row, maxRaise, onChanged }: { row: HRRow; maxRaise: number; onChanged: () => void }) {
  const sorted = [...row.reviews].sort((a, b) => (RELATIONSHIP_ORDER[a.relationship] ?? 9) - (RELATIONSHIP_ORDER[b.relationship] ?? 9))
  const sup = sorted.find((r) => r.relationship === 'SUPERVISOR') ?? null
  const peer = sorted.find((r) => r.relationship === 'PEER') ?? null
  const up = sorted.find((r) => r.relationship === 'SUPERVISEE') ?? null
  const peerSkipped = peer?.status === 'SKIPPED'
  const upSkipped = up?.status === 'SKIPPED'

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <span>{tr('Final appraisal — {fullName}', { fullName: row.employee.fullName })}</span>
          <StatusBadge status={row.status} />
        </DialogTitle>
        <DialogDescription>
          {tr('{position} · {department} · Reports to {x} · {period}', { position: row.employee.position, department: row.employee.department, x: row.employee.supervisorName ?? '—', period: trPeriod(row.period) })}
        </DialogDescription>
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              printAppraisal({
                employeeName: row.employee.fullName,
                position: row.employee.position,
                department: row.employee.department,
                supervisorName: row.employee.supervisorName,
                period: trPeriod(row.period),
                finalScore: row.finalScore,
                overallRating: row.overallRating,
                selfRatings: row.selfRatings,
                perspectives: [
                  { label: tr('Supervisor'), ratings: sup?.status === 'COMPLETED' ? sup.ratings : null },
                  { label: tr('Colleague'), ratings: peer?.status === 'COMPLETED' ? peer.ratings : null },
                  { label: tr('Upward'), ratings: up?.status === 'COMPLETED' ? up.ratings : null },
                ],
                goals: row.goals,
                employeeSummary: row.employeeSummary,
                managerSummary: row.managerSummary,
                signature: row.signature,
                managerSignature: row.managerSignature,
                submittedAt: row.submittedAt,
                completedAt: row.managerSignedAt,
                developmentPlan: row.developmentPlan,
                discussionHeldAt: row.discussionHeldAt,
                discussionNotes: row.discussionNotes,
                employeeResponse: row.employeeResponse,
                employeeFinalComment: row.employeeFinalComment,
                employeeAcknowledgedAt: row.employeeAcknowledgedAt,
                nextLevelApproverName: row.nextLevelApproverName,
                nextLevelApprovedAt: row.nextLevelApprovedAt,
                raise: { proposed: row.proposedRaise, approved: row.approvedRaise, status: row.raiseStatus, note: row.raiseNote },
              })
            }
          >
            <Printer className="me-1.5 h-4 w-4" /> {tr('Print / save as PDF')}
          </Button>
        </div>
      </DialogHeader>

      <ScrollArea className="max-h-[74vh] pe-3">
        <div className="space-y-5 pb-1">
          {/* Weighted result band */}
          <div className="flex flex-wrap gap-2">
            <ScorePill score={row.selfScore} label={tr('Self')} />
            <ScorePill score={sup?.score ?? null} label={tr('Supervisor ({x})', { x: sup?.reviewerName ?? '—' })} />
            <ScorePill score={peer?.score ?? null} label={tr('Colleague ({x})', { x: peer?.reviewerName ?? '—' })} />
            <ScorePill score={up?.score ?? null} label={tr('Upward ({x})', { x: up?.reviewerName ?? '—' })} />
          </div>
          {row.finalScore != null && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{tr('Weighted final score')}</p>
                <p className="text-2xl font-bold text-emerald-800"><bdi dir="ltr">{row.finalScore.toFixed(2)} / 5</bdi></p>
              </div>
              {row.proposedRaise != null && (
                <div className="text-end">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{tr('Proposed salary raise')}</p>
                  <p className="text-2xl font-bold text-emerald-800">+{row.proposedRaise}%</p>
                </div>
              )}
              {row.overallRating != null && (
                <div className="text-end">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{tr('Overall rating')}</p>
                  <p className="font-bold text-emerald-800">{goalOptionLabel(row.overallRating)}</p>
                </div>
              )}
            </div>
          )}

          {row.status === 'COMPLETED' && <RaiseDecision row={row} maxRaise={maxRaise} onChanged={onChanged} />}

          {row.status === 'COMPLETED' && (
            <div className="space-y-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{tr('Discussion, development & sign-off')}</h3>
                <CloseoutSteps a={row} />
              </div>
              {(row.careerGoals || row.developmentNeeds) && (
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <div><span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Career goals')}</span>{row.careerGoals ? <RichText value={row.careerGoals} /> : '—'}</div>
                  <div><span className="block text-xs font-semibold uppercase text-muted-foreground">{tr('Development needs')}</span>{row.developmentNeeds ? <RichText value={row.developmentNeeds} /> : '—'}</div>
                </div>
              )}
              {row.discussionNotes && (
                <div className="text-sm">
                  <p className="font-semibold">{tr('Discussion:')}</p>
                  <RichText value={row.discussionNotes} />
                </div>
              )}
              {row.discussionHeldAt && <DevPlanTable plan={row.developmentPlan} />}
              {row.employeeAcknowledgedAt && (
                <div className={cn('rounded-lg p-2 text-sm', row.employeeResponse !== 'AGREE' && 'bg-amber-50 text-amber-900')}>
                  <p className="font-semibold">{tr('Employee: {x}', { x: RESPONSE_LABEL[row.employeeResponse ?? ''] ?? '—' })}</p>
                  {row.employeeFinalComment && <RichText value={row.employeeFinalComment} className="mt-1" />}
                </div>
              )}
              {row.nextLevelApprovedAt && (
                <div className="space-y-1 text-sm text-muted-foreground">
                  <p>{tr('Signed off by {nextLevelApproverName} on {nextLevelApprovedAt}', { nextLevelApproverName: row.nextLevelApproverName, nextLevelApprovedAt: formatDate(row.nextLevelApprovedAt) })}</p>
                  {row.nextLevelComment && <RichText value={row.nextLevelComment} className="border-s-2 ps-3" />}
                </div>
              )}
            </div>
          )}

          {/* Section-by-section comparison of all perspectives */}
          <div>
            <h3 className="mb-2 text-sm font-semibold">{tr('Competency sections — all perspectives')}</h3>
            <SectionComparison
              perspectives={[
                { label: tr('Self'), ratings: row.selfRatings },
                { label: `${tr('Supervisor')}${sup ? '' : ' —'}`, ratings: sup?.ratings ?? null },
                { label: tr('Colleague'), ratings: peer?.ratings ?? null },
                { label: tr('Upward'), ratings: up?.ratings ?? null },
              ]}
            />
            {(peer == null || up == null || peerSkipped || upSkipped) && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {peer == null ? tr('No colleague shares this employee’s supervisor — the peer review is not applicable. ') : ''}
                {peerSkipped ? tr('The colleague review was skipped by HR. ') : ''}
                {up == null ? tr('This employee has no direct reports — the upward review is not applicable. ') : ''}
                {upSkipped ? tr('The upward review was skipped by HR. ') : ''}
                {tr('Weights were re-normalized across the available perspectives.')}
              </p>
            )}
          </div>

          {/* Goals with self and manager options */}
          <div>
            <h3 className="mb-2 text-sm font-semibold">{tr('Goals and performance objectives')}</h3>
            <GoalsTable goals={row.goals} showManager />
          </div>

          {/* Summary comments */}
          <div className="grid gap-3 md:grid-cols-2">
            {row.employeeSummary && (
              <div className="rounded-lg border p-3 text-sm">
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Employee summary comment')}</p>
                <RichText value={row.employeeSummary} />
              </div>
            )}
            {row.managerSummary && (
              <div className="rounded-lg border p-3 text-sm">
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Manager summary comment')}</p>
                <RichText value={row.managerSummary} />
              </div>
            )}
          </div>

          {/* Reviewer comments per section */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{tr('Reviewer comments (confidential to HR)')}</h3>
            {sorted.map((r) => (
              <div key={r.id} className={cn('rounded-xl border p-3', r.status === 'SKIPPED' && 'opacity-60')}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <RelationshipBadge relationship={r.relationship} />
                    <span className="text-sm font-semibold">{r.reviewerName}</span>
                    {!r.reviewerActive && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800">{tr('has left')}</span>}
                    {r.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800">{tr('overdue')}</span>}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {r.status === 'COMPLETED' ? (
                      <>{tr('Time spent: {timeSpentLabel} · completed {completedAt}', { timeSpentLabel: timeSpentLabel(r.timeSpent), completedAt: formatDate(r.completedAt) })}</>
                    ) : r.status === 'SKIPPED' ? (
                      <>{tr('Skipped by HR · {completedAt}', { completedAt: formatDate(r.completedAt) })}</>
                    ) : (
                      <span className={cn(daysSince(r.assignedAt) >= OVERDUE_DAYS && 'font-medium text-red-600')}>
                        {tr('Pending · {waitingLabel}', { waitingLabel: waitingLabel(daysSince(r.assignedAt)) })}
                      </span>
                    )}
                  </span>
                </div>
                {r.status === 'PENDING' && row.status === 'SUBMITTED' && <PendingReviewActions review={r} onChanged={onChanged} />}
                {r.status === 'COMPLETED' && <SectionCommentList comments={r.comments} />}
              </div>
            ))}
            {sorted.length === 0 && <p className="text-sm text-muted-foreground">{tr('No reviewers were routed yet.')}</p>}
          </div>

          {/* Signature block (from the form) */}
          <div className={cn('rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground')}>
            <p className="mb-1.5 font-semibold uppercase tracking-wide text-muted-foreground">{tr('Signatures')}</p>
            <p>
              {tr('Employee:')} <span className="font-medium text-foreground">{row.signature ?? '—'}</span> {tr('— Date:{x}{submittedAt}', { x: ' ', submittedAt: formatDate(row.submittedAt) })}
            </p>
            <p>
              {tr('Immediate Supervisor:')} <span className="font-medium text-foreground">{row.managerSignature ?? '—'}</span> {tr('— Date:{x}{managerSignedAt}', { x: ' ', managerSignedAt: formatDate(row.managerSignedAt) })}
            </p>
            <p>
              {tr('Next Level Supervisor:')} <span className="font-medium text-foreground">{row.nextLevelApproverName ?? row.nextLevelSupervisorName ?? '—'}</span> {tr('— Date: {nextLevelApprovedAt}', { nextLevelApprovedAt: formatDate(row.nextLevelApprovedAt) })}
            </p>
            <p className="mt-1.5 italic">
              {tr('The signature indicates that the content of this assessment has been reviewed with the employee but does not necessarily signify agreement with the content.')}
            </p>
          </div>

          <p className="text-xs text-muted-foreground">
            {tr('Submitted {submittedAt} · Completed {completedAt}', { submittedAt: formatDate(row.submittedAt), completedAt: formatDate(row.completedAt) })}
          </p>
        </div>
      </ScrollArea>
    </>
  )
}

// ------------------------------------------------------------------
// HR follow-up on a stuck review: hand it to another eligible person,
// or (colleague / upward only) skip it so the appraisal can finish.
// ------------------------------------------------------------------
type Candidate = { id: string; fullName: string; position: string; department: string; pendingReviews: number }

function PendingReviewActions({ review, onChanged }: { review: HRReview; onChanged: () => void }) {
  const { toast } = useToast()
  const [candidates, setCandidates] = useState<Candidate[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [choice, setChoice] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmSkip, setConfirmSkip] = useState(false)
  const canSkip = review.relationship !== 'SUPERVISOR'
  const roleName = review.relationship === 'SUPERVISOR' ? 'supervisor' : review.relationship === 'PEER' ? 'colleague' : 'upward'

  async function openPicker() {
    setPicking(true)
    if (candidates) return
    try {
      const res = await api<{ candidates: Candidate[] }>(`/api/hr/reviews/${review.id}`)
      setCandidates(res.candidates)
    } catch (err) {
      toast({ title: tr('Could not load eligible reviewers'), description: (err as Error).message, variant: 'destructive' })
      setPicking(false)
    }
  }

  async function act(body: Record<string, string>, success: (res: { reviewerName?: string; appraisalCompleted: boolean }) => string) {
    setBusy(true)
    try {
      const res = await api<{ reviewerName?: string; appraisalCompleted: boolean }>(`/api/hr/reviews/${review.id}`, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      toast({ title: success(res), description: res.appraisalCompleted ? tr('All reviews are in — the appraisal is now finalized.') : undefined })
      setPicking(false)
      setChoice('')
      setCandidates(null)
      onChanged()
    } catch (err) {
      toast({ title: tr('Action failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
      setConfirmSkip(false)
    }
  }

  return (
    <div className="rounded-lg bg-muted/40 p-2.5">
      {!picking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-muted-foreground">{tr('Reviewer unavailable or not responding?')}</p>
          <Button size="sm" variant="outline" onClick={openPicker} disabled={busy}>
            <UserRoundCog className="me-1.5 h-3.5 w-3.5" />
            {tr('Reassign')}
          </Button>
          {canSkip && (
            <Button size="sm" variant="outline" onClick={() => setConfirmSkip(true)} disabled={busy}>
              <SkipForward className="me-1.5 h-3.5 w-3.5" />
              {tr('Skip')}
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {review.relationship === 'SUPERVISOR'
              ? tr('Choose an acting supervisor to complete this review, including the manager’s part of the form.')
              : review.relationship === 'PEER'
                ? tr('Eligible: other employees who report to the same supervisor.')
                : tr('Eligible: other direct reports of this employee.')}
          </p>
          {candidates && candidates.length === 0 ? (
            <p className="text-xs font-medium text-foreground">
              {tr('Nobody else is eligible.')}{canSkip ? tr(' Skip this review instead so the appraisal can be finalized.') : ''}
            </p>
          ) : (
            <PersonPicker
              people={(candidates ?? []).map((c) => ({ ...c, note: `${c.pendingReviews} pending` }))}
              value={choice}
              onChange={setChoice}
              disabled={!candidates || busy}
              placeholder={candidates ? tr('Search for the new reviewer') : tr('Loading…')}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPicking(false)} disabled={busy}>
              {tr('Cancel')}
            </Button>
            <Button
              size="sm"
              disabled={!choice || busy}
              onClick={() => act({ action: 'reassign', reviewerId: choice }, (res) => tr('Review reassigned to {reviewerName}', { reviewerName: res.reviewerName }))}
            >
              {tr('Reassign review')}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmSkip} onOpenChange={setConfirmSkip}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Skip the {roleName} review?', { roleName: roleName })}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr('{reviewerName} will no longer see this review. The final score is calculated without it and its weight is re-normalized across the remaining perspectives. This cannot be undone.', { reviewerName: review.reviewerName })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{tr('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                act({ action: 'skip' }, () => tr('The {roleName} review was skipped', { roleName: roleName }))
              }}
            >
              {tr('Skip review')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ------------------------------------------------------------------
// HR salary decision: approve the proposed raise, adjust it (0 to the top band) or
// defer it. Adjustments and deferrals need a reason (audited).
// ------------------------------------------------------------------
function RaiseDecision({ row, maxRaise, onChanged }: { row: HRRow; maxRaise: number; onChanged: () => void }) {
  const { toast } = useToast()
  const [mode, setMode] = useState<'APPROVED' | 'ADJUSTED' | 'DEFERRED' | null>(null)
  const [percent, setPercent] = useState(String(row.proposedRaise ?? ''))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(status: 'APPROVED' | 'ADJUSTED' | 'DEFERRED') {
    setBusy(true)
    try {
      await api(`/api/hr/appraisals/${row.id}/raise`, { method: 'POST', body: JSON.stringify({ status, percent: Number(percent), note }) })
      toast({ title: tr('Raise decision saved') })
      setMode(null)
      onChanged()
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const monthly = (pct: number | null) =>
    row.salary != null && pct != null ? tr(' · +{x} / month', { x: ((row.salary * pct) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) }) : ''

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Banknote className="h-4 w-4 text-brand-700" /> {tr('Salary decision')}
        </h3>
        <span className="text-xs text-muted-foreground">
          {tr('Proposed +{proposedRaise}%{monthly}', { proposedRaise: row.proposedRaise, monthly: monthly(row.proposedRaise) })}
          {row.salary != null ? tr(' · salary {salary}', { salary: row.salary.toLocaleString('en-US') }) : tr(' · no salary on file')}
        </span>
      </div>
      {row.raiseStatus && !mode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p>
            <span className="font-semibold">
              {row.raiseStatus === 'DEFERRED' ? tr('Deferred') : `${row.raiseStatus === 'ADJUSTED' ? tr('Adjusted to') : tr('Approved')} +${row.approvedRaise}%`}
            </span>
            {tr('{monthly} · by {raiseDecidedBy} on {raiseDecidedAt}', { monthly: monthly(row.approvedRaise), raiseDecidedBy: row.raiseDecidedBy, raiseDecidedAt: formatDate(row.raiseDecidedAt) })}
            {row.raiseNote ? ` — “${row.raiseNote}”` : ''}
          </p>
          <Button size="sm" variant="ghost" onClick={() => setMode('ADJUSTED')}>
            {tr('Change')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => save('APPROVED')}>
              {tr('Approve +{proposedRaise}%', { proposedRaise: row.proposedRaise })}
            </Button>
            <Button size="sm" variant={mode === 'ADJUSTED' ? 'default' : 'outline'} onClick={() => setMode('ADJUSTED')}>
              {tr('Adjust')}
            </Button>
            <Button size="sm" variant={mode === 'DEFERRED' ? 'default' : 'outline'} onClick={() => setMode('DEFERRED')}>
              {tr('Defer')}
            </Button>
          </div>
          {(mode === 'ADJUSTED' || mode === 'DEFERRED') && (
            <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-end">
              {mode === 'ADJUSTED' ? (
                <div className="space-y-1">
                  <Label htmlFor={`pct-${row.id}`} className="text-xs">{tr('Raise %')}</Label>
                  <Input id={`pct-${row.id}`} type="number" min={0} max={maxRaise} step={0.5} value={percent} onChange={(e) => setPercent(e.target.value)} />
                </div>
              ) : (
                <span />
              )}
              <div className="space-y-1">
                <Label htmlFor={`note-${row.id}`} className="text-xs">{tr('Reason *')}</Label>
                <Textarea id={`note-${row.id}`} rows={1} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('e.g. budget cap, probation, promotion pending')} />
              </div>
              <Button size="sm" disabled={busy || !note.trim()} onClick={() => save(mode)}>
                {tr('Save')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
