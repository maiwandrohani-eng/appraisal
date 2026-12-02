import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { cycleDTO, getCurrentCycle } from '@/lib/cycles'
import { eligibility } from '@/lib/eligibility'
import { isOverdue } from '@/lib/reminders'
import { getScoringConfig, maxRaise } from '@/lib/scoring-config'
import { averageRatings, type Goal, type Ratings, type SectionComments } from '@/lib/constants'
import { employeeDTO } from '@/lib/serialize'
import { isResponse, requireHR } from '@/lib/auth'

// GET /api/hr — the HR dashboard: every employee and the complete final
// appraisal of all staff — all 27-item form ratings per perspective, section
// comments, goals with self and manager options, summary comments,
// signatures, the weighted final score and the proposed 1–5% salary raise.
// RESTRICTED: only the HR role can call this endpoint — employees and admin
// accounts are rejected with 403, and the HR Dashboard tab is hidden for them.
export async function GET(request: Request) {
  const session = await requireHR(request)
  if (isResponse(session)) return session

  const parseJson = <T>(raw: string | null | undefined, fallback: T): T => {
    if (!raw) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  }

  const employees = await db.employee.findMany({
    where: { active: true },
    include: { supervisor: true },
    orderBy: { code: 'asc' },
  })

  const appraisals = await db.appraisal.findMany({
    include: {
      employee: { include: { supervisor: { include: { supervisor: true } } } },
      reviews: { include: { reviewer: true } },
      cycle: true,
    },
    orderBy: [{ cycle: { startDate: 'desc' } }, { submittedAt: 'asc' }],
  })

  const rows = appraisals.map((a) => {
    const goals = parseJson<Goal[]>(a.goals, [])
    const managerGoalRatings = parseJson<Record<string, number>>(a.managerGoalRatings, {})
    const reviewScores = a.reviews.map((r) => ({
      id: r.id,
      reviewerId: r.reviewerId,
      assignedAt: r.createdAt,
      relationship: r.relationship as 'SUPERVISOR' | 'PEER' | 'SUPERVISEE',
      reviewerName: r.reviewer.fullName,
      reviewerActive: r.reviewer.active,
      overdue: r.status === 'PENDING' && isOverdue(a.cycle?.reviewDeadline),
      status: r.status,
      timeSpent: r.timeSpent,
      score: averageRatings(parseJson<Ratings>(r.ratings, {})),
      ratings: parseJson<Ratings>(r.ratings, {}),
      comments: parseJson<SectionComments>(r.comments, {}),
      completedAt: r.completedAt,
    }))
    const supervisorReview = reviewScores.find((r) => r.relationship === 'SUPERVISOR') ?? null
    return {
      id: a.id,
      period: a.period,
      status: a.status,
      employee: employeeDTO(a.employee),
      // Employee part of the form
      selfScore: averageRatings(parseJson<Ratings>(a.selfRatings, {})),
      selfRatings: parseJson<Ratings>(a.selfRatings, {}),
      selfComments: parseJson<SectionComments>(a.selfComments, {}),
      goals: goals.map((g) => ({ ...g, managerRating: g.managerRating ?? managerGoalRatings[g.id] ?? null })),
      employeeSummary: a.employeeSummary,
      signature: a.signature, // employee signature
      // Manager part of the form (immediate supervisor)
      managerSummary: a.managerSummary,
      overallRating: a.overallRating,
      managerSignature: a.managerSignature,
      managerSignedAt: supervisorReview?.completedAt ?? null,
      // Next level supervisor (if required) — from the org chart
      nextLevelSupervisorName: a.employee.supervisor?.supervisor?.fullName ?? null,
      reviews: reviewScores,
      finalScore: a.finalScore,
      proposedRaise: a.proposedRaise,
      submittedAt: a.submittedAt,
      completedAt: a.completedAt,
      salary: a.employee.salary,
      // Development & close-out
      careerGoals: a.careerGoals,
      developmentNeeds: a.developmentNeeds,
      developmentPlan: parseJson<{ area: string; action: string; support: string; targetDate: string }[]>(a.developmentPlan, []),
      discussionHeldAt: a.discussionHeldAt,
      discussionNotes: a.discussionNotes,
      employeeResponse: a.employeeResponse,
      employeeFinalComment: a.employeeFinalComment,
      employeeAcknowledgedAt: a.employeeAcknowledgedAt,
      nextLevelApproverName: a.nextLevelApproverName,
      nextLevelComment: a.nextLevelComment,
      nextLevelApprovedAt: a.nextLevelApprovedAt,
      // Salary decision
      approvedRaise: a.approvedRaise,
      raiseStatus: a.raiseStatus,
      raiseNote: a.raiseNote,
      raiseDecidedBy: a.raiseDecidedBy,
      raiseDecidedAt: a.raiseDecidedAt,
    }
  })

  const cycle = await getCurrentCycle()
  const currentPeriod = cycle?.label ?? null
  const currentRows = rows.filter((r) => r.period === currentPeriod)
  const completedCurrent = currentRows.filter((r) => r.status === 'COMPLETED')
  const withCurrent = new Set(currentRows.map((r) => r.employee.id))
  // Only staff who are appraised this cycle count as "not started".
  const notStarted: ReturnType<typeof employeeDTO>[] = []
  const notEligible: (ReturnType<typeof employeeDTO> & { reason: string })[] = []
  for (const e of employees) {
    if (withCurrent.has(e.id)) continue
    const el = cycle ? await eligibility(e, cycle) : { eligible: true as const }
    if (el.eligible) notStarted.push(employeeDTO(e))
    else if (e.active) notEligible.push({ ...employeeDTO(e), reason: el.reason })
  }
  // Raise budget: monthly cost of approved (or, until decided, proposed) raises.
  const budget = currentRows.reduce(
    (acc, r) => {
      if (r.status !== 'COMPLETED' || r.salary == null) return acc
      const pct = r.raiseStatus ? (r.approvedRaise ?? 0) : (r.proposedRaise ?? 0)
      acc.monthly += (r.salary * pct) / 100
      if (!r.raiseStatus) acc.undecided += 1
      return acc
    },
    { monthly: 0, undecided: 0 }
  )

  const avgFinal =
    completedCurrent.length > 0
      ? Math.round((completedCurrent.reduce((s, r) => s + (r.finalScore ?? 0), 0) / completedCurrent.length) * 100) / 100
      : null
  const avgRaise =
    completedCurrent.length > 0
      ? Math.round((completedCurrent.reduce((s, r) => s + (r.proposedRaise ?? 0), 0) / completedCurrent.length) * 10) / 10
      : null

  return NextResponse.json({
    employees: employees.map(employeeDTO),
    appraisals: rows,
    currentPeriod,
    currentCycle: cycle ? cycleDTO(cycle) : null,
    scoring: await getScoringConfig().then((c) => ({ ...c, maxRaise: maxRaise(c) })),
    stats: {
      totalEmployees: employees.length,
      inProgress: currentRows.filter((r) => r.status === 'SUBMITTED').length,
      completed: completedCurrent.length,
      notStarted: notStarted.length,
      avgFinalScore: avgFinal,
      avgProposedRaise: avgRaise,
      raiseBudgetMonthly: Math.round(budget.monthly * 100) / 100,
      raisesUndecided: budget.undecided,
      overdueReviews: currentRows.reduce((n, r) => n + r.reviews.filter((x) => x.overdue).length, 0),
      reviewsOnLeavers: currentRows.reduce((n, r) => n + r.reviews.filter((x) => x.status === 'PENDING' && !x.reviewerActive).length, 0),
    },
    notStartedEmployees: notStarted,
    notEligibleEmployees: notEligible,
  })
}
