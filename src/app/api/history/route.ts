import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { averageRatings, type Goal, type Ratings, type SectionComments } from '@/lib/constants'
import { isResponse, requireEmployee } from '@/lib/auth'

// GET /api/history — my completed appraisal results (the signed-in employee):
// the complete finalized 360° form (section ratings and comments per
// perspective, goals with self and manager options, summary comments,
// overall rating, signatures, final score) and the reviews they completed
// for colleagues. Reviewer identities stay confidential — reviews are shown
// by relationship only. Salary-raise proposals are visible to HR only.
export async function GET(request: Request) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const employeeId = session.employeeId as string

  const employee = await db.employee.findUnique({ where: { id: employeeId } })
  if (!employee) return NextResponse.json({ error: 'Employee not found.' }, { status: 404 })

  const parseJson = <T>(raw: string | null | undefined, fallback: T): T => {
    if (!raw) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  }

  const appraisals = await db.appraisal.findMany({
    where: { employeeId, status: 'COMPLETED' },
    include: { reviews: true },
    orderBy: { completedAt: 'desc' },
  })

  const myAppraisals = appraisals.map((a) => {
    const goals = parseJson<Goal[]>(a.goals, [])
    const managerGoalRatings = parseJson<Record<string, number>>(a.managerGoalRatings, {})
    const supervisorReview = a.reviews.find((r) => r.relationship === 'SUPERVISOR') ?? null
    return {
      id: a.id,
      period: a.period,
      selfScore: averageRatings(parseJson<Ratings>(a.selfRatings, {})),
      finalScore: a.finalScore,
      completedAt: a.completedAt,
      submittedAt: a.submittedAt,
      selfRatings: parseJson<Ratings>(a.selfRatings, {}),
      selfComments: parseJson<SectionComments>(a.selfComments, {}),
      goals: goals.map((g) => ({ ...g, managerRating: g.managerRating ?? managerGoalRatings[g.id] ?? null })),
      employeeSummary: a.employeeSummary,
      managerSummary: a.managerSummary,
      overallRating: a.overallRating,
      signature: a.signature,
      managerSignature: a.managerSignature,
      managerSignedAt: supervisorReview?.completedAt ?? null,
      careerGoals: a.careerGoals,
      developmentNeeds: a.developmentNeeds,
      developmentPlan: parseJson<{ area: string; action: string; support: string; targetDate: string }[]>(a.developmentPlan, []),
      discussionHeldAt: a.discussionHeldAt,
      discussionNotes: a.discussionNotes,
      employeeResponse: a.employeeResponse,
      employeeFinalComment: a.employeeFinalComment,
      employeeAcknowledgedAt: a.employeeAcknowledgedAt,
      nextLevelApproverName: a.nextLevelApproverName,
      nextLevelApprovedAt: a.nextLevelApprovedAt,
      reviews: a.reviews.filter((r) => r.status === 'COMPLETED').map((r) => ({
        relationship: r.relationship as 'SUPERVISOR' | 'PEER' | 'SUPERVISEE',
        score: averageRatings(parseJson<Ratings>(r.ratings, {})),
        ratings: parseJson<Ratings>(r.ratings, {}),
        comments: parseJson<SectionComments>(r.comments, {}),
        completedAt: r.completedAt,
      })),
    }
  })

  const given = await db.review.findMany({
    where: { reviewerId: employeeId, status: 'COMPLETED' },
    include: { appraisal: { include: { employee: true } } },
    orderBy: { completedAt: 'desc' },
  })

  const reviewsGiven = given.map((r) => ({
    id: r.id,
    relationship: r.relationship as 'SUPERVISOR' | 'PEER' | 'SUPERVISEE',
    period: r.appraisal.period,
    subjectName: r.appraisal.employee.fullName,
    subjectPosition: r.appraisal.employee.position,
    myScore: averageRatings(parseJson<Ratings>(r.ratings, {})),
    myComments: parseJson<SectionComments>(r.comments, {}),
    completedAt: r.completedAt,
  }))

  return NextResponse.json({ appraisals: myAppraisals, reviewsGiven })
}
