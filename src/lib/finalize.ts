import { db } from '@/lib/db'
import type { Ratings } from '@/lib/constants'
import { computeFinalResult } from '@/lib/scoring'
import { notify } from '@/lib/notify'
import { getScoringConfig } from '@/lib/scoring-config'

// Finalize an appraisal once no review is still PENDING. Only COMPLETED
// reviews are scored; SKIPPED ones (removed by HR) are left out and their
// weight is re-normalized across the remaining perspectives.
export async function finalizeIfDone(
  appraisalId: string
): Promise<{ completed: false } | { completed: true; finalScore: number; proposedRaise: number }> {
  const appraisal = await db.appraisal.findUnique({
    where: { id: appraisalId },
    include: { reviews: { include: { reviewer: true } }, employee: true },
  })
  if (!appraisal || appraisal.status !== 'SUBMITTED') return { completed: false }
  if (appraisal.reviews.some((r) => r.status === 'PENDING')) return { completed: false }

  const result = computeFinalResult(
    JSON.parse(appraisal.selfRatings || '{}') as Ratings,
    appraisal.reviews
      .filter((r) => r.status === 'COMPLETED')
      .map((r) => ({
        relationship: r.relationship,
        reviewerName: r.reviewer.fullName,
        ratings: JSON.parse(r.ratings || '{}') as Ratings,
      })),
    await getScoringConfig()
  )
  await db.appraisal.update({
    where: { id: appraisalId },
    data: {
      status: 'COMPLETED',
      finalScore: result.finalScore,
      proposedRaise: result.proposedRaise,
      completedAt: new Date(),
    },
  })
  // Next step: the supervisor discusses the result with the employee.
  const label = appraisal.period.split(' · ')[0]
  await notify(appraisal.employeeId, {
    kind: 'RESULT',
    title: `Your ${label} appraisal is complete`,
    body: 'All reviews are in. Your supervisor will discuss the result with you; afterwards you can add your comments and acknowledge it.',
    tab: 'self',
  })
  await notify(appraisal.employee.supervisorId, {
    kind: 'SIGNOFF',
    title: `Discuss ${appraisal.employee.fullName}'s appraisal`,
    body: `${appraisal.employee.fullName}'s ${label} appraisal is complete. Hold the appraisal discussion, agree development actions and record it under Sign-offs.`,
    tab: 'signoffs',
  })
  return { completed: true, finalScore: result.finalScore, proposedRaise: result.proposedRaise }
}
