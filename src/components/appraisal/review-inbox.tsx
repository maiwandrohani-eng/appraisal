'use client'

import { useState } from 'react'
import { ClipboardCheck, Inbox, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { api, formatDate } from '@/lib/client'
import { ReviewDialog } from './review-dialog'
import { EmptyState, Initials, RelationshipBadge, ScorePill, type ReviewTask } from './shared'

// Shared inbox used by the Manager tab (mode="SUPERVISOR") and the
// Subordinate tab (mode="OTHERS": colleague + upward reviews).
export function ReviewInbox({
  mode,
  me,
  reviews,
  onChanged,
}: {
  mode: 'SUPERVISOR' | 'OTHERS'
  me: { id: string; fullName: string } | null
  reviews: ReviewTask[]
  onChanged: () => void
}) {
  const [selected, setSelected] = useState<ReviewTask | null>(null)
  const [open, setOpen] = useState(false)

  const isManagerTab = mode === 'SUPERVISOR'
  const tasks = reviews.filter((r) => (isManagerTab ? r.relationship === 'SUPERVISOR' : r.relationship !== 'SUPERVISOR'))
  const pending = tasks.filter((r) => r.status === 'PENDING')
  const completed = tasks.filter((r) => r.status === 'COMPLETED')

  function openTask(task: ReviewTask) {
    setSelected(task)
    setOpen(true)
  }

  if (!me) {
    return (
      <EmptyState
        icon={<UserRound />}
        title="Select who you are first"
        description="Create your profile in the Self-Assessment tab, or switch to an existing employee from the header to open this inbox."
      />
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight">
          {isManagerTab ? 'Assessments from your supervisees' : 'Colleague and upward reviews'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isManagerTab
            ? 'Self-assessments submitted by employees who identified you as their supervisor land here for your manager review.'
            : 'Assessments routed to you as a colleague (an employee who reports to the same supervisor as you) or as a direct report assessing their supervisor (upward review).'}
        </p>
      </div>

      {pending.length === 0 && completed.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title={isManagerTab ? 'No supervisee assessments yet' : 'No reviews assigned to you'}
          description={
            isManagerTab
              ? 'When an employee who reports to you submits their self-assessment, it appears here for review.'
              : 'When a colleague or supervisor submits an assessment routed to you, it appears here.'
          }
        />
      ) : (
        <>
          {pending.length > 0 && (
            <section aria-label="Pending reviews" className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                <ClipboardCheck className="h-4 w-4" /> Awaiting your assessment ({pending.length})
              </h3>
              <div className="grid gap-3">
                {pending.map((task) => (
                  <Card key={task.id}>
                    <CardContent className="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap">
                      <Initials name={task.subject.fullName} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{task.subject.fullName}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {task.subject.position} · {task.subject.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <RelationshipBadge relationship={task.relationship} />
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                          {task.appraisal.period} · submitted {formatDate(task.appraisal.submittedAt)}
                        </span>
                        <Button size="sm" onClick={() => openTask(task)}>
                          Assess
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {completed.length > 0 && (
            <section aria-label="Completed reviews" className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Completed by you ({completed.length})</h3>
              <div className="grid gap-3">
                {completed.map((task) => (
                  <Card key={task.id}>
                    <CardContent className="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap">
                      <Initials name={task.subject.fullName} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{task.subject.fullName}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {task.appraisal.period} · completed {formatDate(task.completedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <ScorePill score={task.myScore} label="my score" />
                        <Button size="sm" variant="outline" onClick={() => openTask(task)}>
                          View
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <ReviewDialog
        task={selected}
        open={open}
        onOpenChange={setOpen}
        onCompleted={() => {
          setOpen(false)
          onChanged()
        }}
      />
    </div>
  )
}

// Kept for future refresh-on-focus behaviour without unused warnings.
export async function pingReviews(employeeId: string): Promise<ReviewTask[]> {
  const res = await api<{ reviews: ReviewTask[] }>(`/api/reviews?reviewerId=${employeeId}`)
  return res.reviews
}
