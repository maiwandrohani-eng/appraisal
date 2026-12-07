'use client'

import { useCallback, useEffect, useState } from 'react'
import { History, MessageSquareText, Printer, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CloseoutSteps, DevPlanTable, RESPONSE_LABEL, type DevAction } from './signoffs'
import { printAppraisal } from './print-report'
import { Card, CardContent } from '@/components/ui/card'
import { api, formatDate } from '@/lib/client'
import { goalOptionLabel } from '@/lib/constants'
import type { Goal, Ratings, SectionComments } from '@/lib/constants'
import {
  EmptyState,
  GoalsTable,
  ScorePill,
  SectionComparison,
  SectionCommentList,
  StatusBadge,
  type EmployeeDTO,
} from './shared'
import { tr, trPeriod, localizedRecord } from '@/lib/i18n'
import { RichText } from '@/components/ui/rich-text'

type CompletedAppraisal = {
  id: string
  period: string
  selfScore: number | null
  finalScore: number | null
  completedAt: string | null
  submittedAt: string | null
  selfRatings: Ratings
  selfComments: SectionComments
  goals: Goal[]
  employeeSummary: string | null
  managerSummary: string | null
  overallRating: number | null
  signature: string | null
  managerSignature: string | null
  managerSignedAt: string | null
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
  reviews: {
    relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE'
    score: number | null
    ratings: Ratings
    comments: SectionComments
    completedAt: string | null
  }[]
}

type ReviewGiven = {
  id: string
  relationship: 'SUPERVISOR' | 'PEER' | 'SUPERVISEE'
  period: string
  subjectName: string
  subjectPosition: string
  myScore: number | null
  myComments: SectionComments
  completedAt: string | null
}

const RELATIONSHIP_ORDER: Record<string, number> = { SUPERVISOR: 0, PEER: 1, SUPERVISEE: 2, SELF: 3 }
const RELATIONSHIP_TITLE: Record<string, string> = localizedRecord({
  SUPERVISOR: 'Supervisor review',
  PEER: 'Colleague review',
  SUPERVISEE: 'Upward review (direct report)',
  SELF: 'Self-assessment',
})

export function HistoryTab({ me, refreshKey }: { me: EmployeeDTO | null; refreshKey: number }) {
  const [loading, setLoading] = useState(true)
  const [appraisals, setAppraisals] = useState<CompletedAppraisal[]>([])
  const [given, setGiven] = useState<ReviewGiven[]>([])

  const load = useCallback(async () => {
    if (!me) {
      setAppraisals([])
      setGiven([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await api<{ appraisals: CompletedAppraisal[]; reviewsGiven: ReviewGiven[] }>(`/api/history?employeeId=${me.id}`)
      setAppraisals(res.appraisals)
      setGiven(res.reviewsGiven)
    } catch {
      /* history is non-critical; show empty state */
    } finally {
      setLoading(false)
    }
  }, [me])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  if (!me) {
    return (
      <EmptyState
        icon={<History />}
        title={tr('No history yet')}
        description={tr('Create your profile in the Self-Assessment tab or switch to an existing employee to see their appraisal history.')}
      />
    )
  }

  if (loading) {
    return <div className="h-40 animate-pulse rounded-xl bg-muted" />
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{tr('My appraisal results')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr('The complete finalized 360° form for each period — section scores from every perspective (reviewer identities stay confidential), goals with self and manager options, summary comments and signatures.')}
          </p>
        </div>
        {appraisals.length === 0 ? (
          <EmptyState
            icon={<Star />}
            title={tr('No completed appraisals yet')}
            description={tr('Once your 360° reviews are all completed, the finalized result appears here.')}
          />
        ) : (
          <div className="grid gap-5">
            {appraisals.map((a) => {
              const selfComponent = { relationship: 'SELF' as const, score: a.selfScore, comments: a.selfComments, completedAt: null as string | null }
              const all = [...a.reviews, selfComponent].sort(
                (x, y) => (RELATIONSHIP_ORDER[x.relationship] ?? 9) - (RELATIONSHIP_ORDER[y.relationship] ?? 9)
              )
              return (
                <Card key={a.id}>
                  <CardContent className="space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{trPeriod(a.period)}</h3>
                        <StatusBadge status="COMPLETED" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{tr('Completed {completedAt}', { completedAt: formatDate(a.completedAt) })}</span>
                        <ScorePill score={a.finalScore} label={tr("final")} />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            printAppraisal({
                              employeeName: me.fullName,
                              position: me.position,
                              department: me.department,
                              supervisorName: me.supervisorName,
                              period: trPeriod(a.period),
                              finalScore: a.finalScore,
                              overallRating: a.overallRating,
                              selfRatings: a.selfRatings,
                              perspectives: a.reviews.map((r) => ({
                                label: r.relationship === 'SUPERVISOR' ? tr('Supervisor') : r.relationship === 'PEER' ? tr('Colleague') : tr('Upward'),
                                ratings: r.ratings,
                              })),
                              goals: a.goals,
                              employeeSummary: a.employeeSummary,
                              managerSummary: a.managerSummary,
                              signature: a.signature,
                              managerSignature: a.managerSignature,
                              submittedAt: a.submittedAt,
                              completedAt: a.managerSignedAt,
                              developmentPlan: a.developmentPlan,
                              discussionHeldAt: a.discussionHeldAt,
                              discussionNotes: a.discussionNotes,
                              employeeResponse: a.employeeResponse,
                              employeeFinalComment: a.employeeFinalComment,
                              employeeAcknowledgedAt: a.employeeAcknowledgedAt,
                              nextLevelApproverName: a.nextLevelApproverName,
                              nextLevelApprovedAt: a.nextLevelApprovedAt,
                            })
                          }
                        >
                          <Printer className="me-1.5 h-3.5 w-3.5" /> {tr('PDF')}
                        </Button>
                      </div>
                    </div>

                    {/* Section scores from every perspective */}
                    <SectionComparison
                      perspectives={[
                        { label: tr('Self'), ratings: a.selfRatings },
                        ...a.reviews.map((r) => ({
                          label: r.relationship === 'SUPERVISOR' ? tr('Supervisor') : r.relationship === 'PEER' ? tr('Colleague') : tr('Upward'),
                          ratings: r.ratings,
                        })),
                      ]}
                    />

                    {/* Perspective scores + comments */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {all.map((r, i) => (
                        <div key={`${r.relationship}-${i}`} className="rounded-xl border p-3">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold">{RELATIONSHIP_TITLE[r.relationship]}</p>
                            <ScorePill score={r.score} />
                          </div>
                          <SectionCommentList comments={r.comments} />
                        </div>
                      ))}
                    </div>

                    {/* Goals with self and manager options */}
                    <div>
                      <h4 className="mb-2 text-sm font-semibold">{tr('Goals and performance objectives')}</h4>
                      <GoalsTable goals={a.goals} showManager />
                    </div>

                    {/* Summary comments + overall rating */}
                    {a.overallRating != null && (
                      <p className="text-sm">
                        <span className="font-semibold">{tr('Overall rating:')} </span>
                        {goalOptionLabel(a.overallRating)}
                      </p>
                    )}
                    <div className="grid gap-3 text-sm md:grid-cols-2">
                      {a.employeeSummary && (
                        <div className="rounded-lg border p-3">
                          <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Employee summary comment')}</p>
                          <RichText value={a.employeeSummary} />
                        </div>
                      )}
                      {a.managerSummary && (
                        <div className="rounded-lg border p-3">
                          <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{tr('Manager summary comment')}</p>
                          <RichText value={a.managerSummary} />
                        </div>
                      )}
                    </div>

                    {/* Discussion, development and sign-off */}
                    <div className="space-y-2 rounded-xl border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold">{tr('Discussion & development')}</h4>
                        <CloseoutSteps a={a} />
                      </div>
                      {a.discussionNotes && <RichText value={a.discussionNotes} className="text-sm" />}
                      {a.discussionHeldAt && <DevPlanTable plan={a.developmentPlan} />}
                      {a.employeeAcknowledgedAt && (
                        <div className="space-y-1 text-sm text-muted-foreground">
                          <p>
                            {tr('Your response:')} <span className="font-medium text-foreground">{RESPONSE_LABEL[a.employeeResponse ?? ''] ?? '—'}</span>
                          </p>
                          {a.employeeFinalComment && <RichText value={a.employeeFinalComment} className="border-s-2 ps-3" />}
                        </div>
                      )}
                    </div>

                    {/* Signature block */}
                    <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                      <p className="mb-1.5 font-semibold uppercase tracking-wide text-muted-foreground">{tr('Signatures')}</p>
                      <p>
                        {tr('Employee:')} <span className="font-medium text-foreground">{a.signature ?? '—'}</span> {tr('— Date:{x}{submittedAt}', { x: ' ', submittedAt: formatDate(a.submittedAt) })}
                      </p>
                      <p>
                        {tr('Immediate Supervisor:')} <span className="font-medium text-foreground">{a.managerSignature ?? '—'}</span> {tr('— Date: {managerSignedAt}', { managerSignedAt: formatDate(a.managerSignedAt) })}
                      </p>
                      <p>
                        {tr('Next-level supervisor:')} <span className="font-medium text-foreground">{a.nextLevelApproverName ?? '—'}</span> {tr('— Date: {nextLevelApprovedAt}', { nextLevelApprovedAt: formatDate(a.nextLevelApprovedAt) })}
                      </p>
                      <p className="mt-1 italic">
                        {tr('The signature indicates that the content of this assessment has been reviewed with the employee but does not necessarily signify agreement with the content.')}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{tr('Reviews I completed')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tr('Your manager, colleague and upward reviews of others.')}</p>
        </div>
        {given.length === 0 ? (
          <EmptyState
            icon={<History />}
            title={tr('No reviews given yet')}
            description={tr('Reviews you complete under “Reviews to complete” appear here.')}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {given.map((r) => (
              <Card key={r.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{r.subjectName}</p>
                      <p className="text-xs text-muted-foreground">{r.subjectPosition}</p>
                    </div>
                    <ScorePill score={r.myScore} label={tr('my score')} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {RELATIONSHIP_TITLE[r.relationship]} · {trPeriod(r.period)} · {formatDate(r.completedAt)}
                  </p>
                  {Object.keys(r.myComments ?? {}).length > 0 && (
                    <div className="rounded-lg border bg-muted/30 p-2.5">
                      <MessageSquareText className="mb-1 h-3.5 w-3.5 text-muted-foreground" />
                      <SectionCommentList comments={r.myComments} />
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
