import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { averageRatings, type Goal, type Ratings, type SectionComments } from '@/lib/constants'
import { employeeDTO } from '@/lib/serialize'
import { isResponse, requireEmployee } from '@/lib/auth'

// GET /api/reviews — every 360° review task assigned to me (the signed-in
// employee). SUPERVISOR tasks belong to the Manager tab; PEER and SUPERVISEE
// tasks belong to the Subordinate tab.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const reviewerId = session.employeeId as string

  const reviewer = await db.employee.findUnique({ where: { id: reviewerId } })
  if (!reviewer) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const reviews = await db.review.findMany({
    where: { reviewerId, status: { not: 'SKIPPED' } },
    include: {
      appraisal: {
        include: { employee: { include: { supervisor: true } } },
      },
    },
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
  })

  const parseJson = <T>(raw: string | null | undefined, fallback: T): T => {
    if (!raw) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  }

  const items = reviews.map((r) => ({
    id: r.id,
    relationship: r.relationship,
    status: r.status,
    timeSpent: r.timeSpent,
    myScore: r.status === 'COMPLETED' ? averageRatings(parseJson<Ratings>(r.ratings, {})) : null,
    // The reviewer's own answers — also for a review HR reopened, so they can correct it.
    myRatings: r.status !== 'SKIPPED' && r.ratings !== '{}' ? parseJson<Ratings>(r.ratings, {}) : null,
    myComments: r.status !== 'SKIPPED' && r.comments ? parseJson<SectionComments>(r.comments, {}) : null,
    completedAt: r.completedAt,
    createdAt: r.createdAt,
    subject: employeeDTO(r.appraisal.employee),
    appraisal: {
      id: r.appraisal.id,
      period: r.appraisal.period,
      status: r.appraisal.status,
      submittedAt: r.appraisal.submittedAt,
      selfRatings: parseJson<Ratings>(r.appraisal.selfRatings, {}),
      selfComments: parseJson<SectionComments>(r.appraisal.selfComments, {}),
      goals: parseJson<Goal[]>(r.appraisal.goals, []),
      employeeSummary: r.appraisal.employeeSummary,
    },
  }))

  return NextResponse.json({ reviews: items })
}
