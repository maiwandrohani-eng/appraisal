import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  GOAL_OPTIONS,
  RELATIONSHIP_LABELS,
  TIME_SPENT_OPTIONS,
  missingItems,
  type Goal,
  type Ratings,
  type SectionComments,
} from '@/lib/constants'
import { finalizeIfDone } from '@/lib/finalize'
import { forbidden, isResponse, requireEmployee } from '@/lib/auth'

function parseGoals(raw: string | null): Goal[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Goal[]) : []
  } catch {
    return []
  }
}

// POST /api/reviews/[id] — a reviewer submits their complete 360° assessment
// of the subject: time spent, all 27 competency items with a comment per
// section, and — for the supervisor — the manager's part of the form
// (goal options, overall rating, manager summary comment, signature).
// When the last pending review is completed, the appraisal is finalized
// automatically: weighted final score + proposed 1–5% salary raise.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireEmployee(request)
  if (isResponse(session)) return session
  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const review = await db.review.findUnique({
    where: { id },
    include: { appraisal: { include: { employee: true } } },
  })
  if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 })
  if (review.reviewerId !== session.employeeId) return forbidden('You can only submit your own review tasks.')
  if (review.status === 'COMPLETED')
    return NextResponse.json({ error: 'This review has already been submitted.' }, { status: 409 })
  if (review.status !== 'PENDING')
    return NextResponse.json({ error: 'This review was withdrawn by HR.' }, { status: 409 })
  if (review.appraisal.status !== 'SUBMITTED')
    return NextResponse.json({ error: 'The appraisal is no longer open for review.' }, { status: 409 })

  const isSupervisor = review.relationship === 'SUPERVISOR'

  // --- Time spent interacting with the employee ----------------------------
  const timeSpent = String(body.timeSpent ?? '')
  if (!TIME_SPENT_OPTIONS.some((t) => t.value === timeSpent))
    return NextResponse.json({ error: 'Please indicate how often you interact with this employee (Time Spent).' }, { status: 400 })

  // --- The 27 competency items + comments ----------------------------------
  const ratings = (body.ratings ?? {}) as Ratings
  const missing = missingItems(ratings)
  if (missing.length > 0)
    return NextResponse.json(
      { error: `Please rate every item of the form (missing ${missing.length} item(s): ${missing[0]}…).` },
      { status: 400 }
    )
  const comments: SectionComments = body.comments && typeof body.comments === 'object' ? body.comments : {}

  // --- Manager's part of the form (supervisor only) ------------------------
  let managerGoalRatings: Record<string, number> | null = null
  let overallRating: number | null = null
  let managerSummary: string | null = null
  let managerSignature: string | null = null

  if (isSupervisor) {
    const goals = parseGoals(review.appraisal.goals)
    const rawGoalRatings = (body.managerGoalRatings ?? {}) as Record<string, unknown>
    const missingGoals = goals.filter((g) => {
      const value = Number(rawGoalRatings[g.id])
      return !GOAL_OPTIONS.some((o) => o.value === value)
    })
    if (goals.length === 0 || missingGoals.length > 0)
      return NextResponse.json(
        { error: 'Please complete the Manager’s Assessment option for every goal (Option 1, 2 or 3).' },
        { status: 400 }
      )
    managerGoalRatings = {}
    for (const g of goals) managerGoalRatings[g.id] = Number(rawGoalRatings[g.id])

    overallRating = Number(body.overallRating)
    if (!GOAL_OPTIONS.some((o) => o.value === overallRating))
      return NextResponse.json({ error: 'Please select the OVERALL RATING (Option 1, 2 or 3).' }, { status: 400 })

    managerSummary = String(body.managerSummary ?? '').trim() || null
    managerSignature = String(body.managerSignature ?? '').trim()
    if (managerSignature.length < 2)
      return NextResponse.json({ error: 'Please type your name to sign as the immediate supervisor.' }, { status: 400 })
  }

  await db.review.update({
    where: { id },
    data: {
      timeSpent,
      ratings: JSON.stringify(ratings),
      comments: JSON.stringify(comments),
      status: 'COMPLETED',
      completedAt: new Date(),
    },
  })

  if (isSupervisor) {
    await db.appraisal.update({
      where: { id: review.appraisalId },
      data: {
        managerGoalRatings: JSON.stringify(managerGoalRatings),
        overallRating,
        managerSummary,
        managerSignature,
      },
    })
  }

  // Finalize the appraisal once no routed review is still pending.
  const outcome = await finalizeIfDone(review.appraisalId)
  const allCompleted = outcome.completed
  const finalScore = outcome.completed ? outcome.finalScore : null
  const proposedRaise = outcome.completed ? outcome.proposedRaise : null

  return NextResponse.json({
    review: { id, status: 'COMPLETED', relationship: review.relationship, relationshipLabel: RELATIONSHIP_LABELS[review.relationship] },
    appraisalCompleted: allCompleted,
    finalScore,
    proposedRaise,
  })
}
