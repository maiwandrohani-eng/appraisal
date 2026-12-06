'use client'

import { useEffect, useMemo, useState } from 'react'
import { Network } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/client'
import { cn } from '@/lib/utils'
import { EmptyState, GoalPlanBadge, Initials, ScorePill } from './shared'
import { tr, trPeriod, localizedMap } from '@/lib/i18n'

type Member = {
  id: string
  fullName: string
  position: string
  department: string
  depth: number
  managerName: string
  eligible: boolean
  stage: string
  reviewsDone: number
  reviewsTotal: number
  finalScore: number | null
  overallRating: number | null
  goalPlans: { period: string; status: string | null }[]
}

const STAGE: Record<string, { label: string; cls: string }> = localizedMap({
  NOT_STARTED: { label: 'Not started', cls: 'bg-muted text-muted-foreground' },
  DRAFT: { label: 'Draft', cls: 'bg-stone-200 text-stone-700' },
  IN_REVIEW: { label: 'In 360° review', cls: 'bg-amber-100 text-amber-800' },
  DISCUSSION: { label: 'Awaiting discussion', cls: 'bg-brand-100 text-brand-800' },
  ACKNOWLEDGEMENT: { label: 'Awaiting acknowledgement', cls: 'bg-brand-100 text-brand-800' },
  SIGN_OFF: { label: 'Awaiting sign-off', cls: 'bg-brand-100 text-brand-800' },
  CLOSED: { label: 'Closed', cls: 'bg-emerald-100 text-emerald-800' },
}, ['label'])

// Managers / department heads: everyone in their reporting line at a glance.
export function TeamOverview({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<{ period: string | null; members: Member[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<{ period: string | null; members: Member[] }>('/api/team')
      .then(setData)
      .catch((e) => setError((e as Error).message))
  }, [refreshKey])

  const summary = useMemo(() => {
    const m = (data?.members ?? []).filter((x) => x.eligible)
    return {
      total: m.length,
      submitted: m.filter((x) => !['NOT_STARTED', 'DRAFT'].includes(x.stage)).length,
      closed: m.filter((x) => x.stage === 'CLOSED').length,
      plansApproved: m.filter((x) => x.goalPlans.some((g) => g.status === 'APPROVED')).length,
    }
  }, [data])

  if (error) return <EmptyState icon={<Network />} title={tr('Team overview unavailable')} description={error} />
  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  if (data.members.length === 0)
    return <EmptyState icon={<Network />} title={tr('No one reports to you')} description={tr('People who report to you, directly or indirectly, appear here.')} />

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Network className="h-5 w-5 text-brand-700" />
          {tr('Team overview')}{data.period ? ` — ${trPeriod(data.period.split(' · ')[0])}` : ''}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('Everyone in your reporting line, direct and indirect. Salary and raise information stays with HR.')}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [tr('People'), summary.total],
          [tr('Submitted'), `${summary.submitted}/${summary.total}`],
          [tr('Closed'), `${summary.closed}/${summary.total}`],
          [tr('Goals approved'), `${summary.plansApproved}/${summary.total}`],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="text-xl font-bold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Employee')}</TableHead>
                <TableHead className="hidden md:table-cell">{tr('Reports to')}</TableHead>
                <TableHead>{tr('Appraisal')}</TableHead>
                <TableHead className="text-center">{tr('Reviews')}</TableHead>
                <TableHead className="text-center">{tr('Final')}</TableHead>
                <TableHead>{tr('Goal plan')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.members.map((m) => {
                const st = m.eligible ? (STAGE[m.stage] ?? STAGE.NOT_STARTED) : { label: tr('Not appraised this period'), cls: 'bg-muted text-muted-foreground' }
                return (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5" style={{ paddingInlineStart: `${(m.depth - 1) * 20}px` }}>
                        <Initials name={m.fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{m.fullName}</p>
                          <p className="truncate text-xs text-muted-foreground">{m.position}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{m.managerName}</TableCell>
                    <TableCell>
                      <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', st.cls)}>{st.label}</span>
                    </TableCell>
                    <TableCell className="text-center text-sm tabular-nums">{m.reviewsTotal ? `${m.reviewsDone}/${m.reviewsTotal}` : '—'}</TableCell>
                    <TableCell className="text-center">
                      <ScorePill score={m.finalScore} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {m.goalPlans.map((g) => (
                          <span key={g.period} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            {trPeriod(g.period)}: <GoalPlanBadge status={g.status} />
                          </span>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
