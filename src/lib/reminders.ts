import { db } from '@/lib/db'
import { eligibility } from '@/lib/eligibility'
import { hrStaffIds, notify } from '@/lib/notify'
import { getSetting, setSetting } from '@/lib/settings'

const DAY = 24 * 60 * 60 * 1000
const THROTTLE_MS = 6 * 60 * 60 * 1000 // run at most every 6 hours unless forced

export const daysUntil = (d: Date | null | undefined) => (d ? Math.ceil((d.getTime() - Date.now()) / DAY) : null)
export const isOverdue = (d: Date | null | undefined) => !!d && d.getTime() < Date.now()
const shortLabel = (label: string) => label.split(' · ')[0]
const week = () => Math.floor(Date.now() / (7 * DAY))
const fmt = (d: Date) => d.toISOString().slice(0, 10)

// "due in 2 days" / "overdue since …" phrasing for a deadline.
function dueText(d: Date) {
  const left = daysUntil(d)!
  return left < 0 ? `was due ${fmt(d)}` : left === 0 ? 'is due today' : `is due in ${left} day${left === 1 ? '' : 's'} (${fmt(d)})`
}

// Send reminders for work that is due soon or overdue. Each reminder has a
// dedupe key so people get at most one per item per week (or one "due soon").
export async function runReminders(force = false): Promise<{ ran: boolean; sent: number }> {
  if (!force) {
    const last = Number(await getSetting('lastReminderRun'))
    if (Number.isFinite(last) && Date.now() - last < THROTTLE_MS) return { ran: false, sent: 0 }
  }
  await setSetting('lastReminderRun', String(Date.now()))
  const before = await db.notification.count({ where: { kind: 'REMINDER' } })

  const cycles = await db.cycle.findMany({ where: { status: { in: ['PLANNING', 'APPRAISAL'] } } })
  const employees = await db.employee.findMany({ where: { active: true } })

  for (const cycle of cycles) {
    const label = shortLabel(cycle.label)

    // --- Goal plans -----------------------------------------------------------
    const plans = await db.goalPlan.findMany({ where: { cycleId: cycle.id }, include: { employee: true } })
    const dl = cycle.planningDeadline
    const soonOrLate = (d: Date | null) => d && daysUntil(d)! <= 3
    for (const plan of plans.filter((p) => p.status === 'SUBMITTED')) {
      const supervisorId = plan.employee.supervisorId
      const waited = Math.floor((Date.now() - (plan.submittedAt ?? plan.updatedAt).getTime()) / DAY)
      if (supervisorId && (soonOrLate(dl) || waited >= 5)) {
        await notify(supervisorId, {
          kind: 'REMINDER',
          title: `Approve ${plan.employee.fullName}'s goals`,
          body: `${plan.employee.fullName}'s ${label} goal plan is waiting for your approval${dl ? ` — goal planning ${dueText(dl)}` : ''}.`,
          tab: 'goals',
          dedupeKey: `rem-plan:${plan.id}:${week()}`,
        })
      }
    }
    if (soonOrLate(dl)) {
      const planned = new Set(plans.filter((p) => p.status === 'SUBMITTED' || p.status === 'APPROVED').map((p) => p.employeeId))
      for (const e of employees) {
        if (planned.has(e.id) || !(await eligibility(e, cycle)).eligible) continue
        await notify(e.id, {
          kind: 'REMINDER',
          title: `Plan your ${label} goals`,
          body: `Please plan your goals and submit them to your supervisor — goal planning ${dueText(dl!)}.`,
          tab: 'goals',
          dedupeKey: `rem-myplan:${cycle.id}:${week()}`,
        })
      }
    }

    if (cycle.status !== 'APPRAISAL') continue

    // --- Self-assessments -----------------------------------------------------
    const sd = cycle.selfAssessmentDeadline
    if (soonOrLate(sd)) {
      const submitted = new Set(
        (await db.appraisal.findMany({ where: { cycleId: cycle.id, status: { not: 'DRAFT' } }, select: { employeeId: true } })).map(
          (a) => a.employeeId
        )
      )
      for (const e of employees) {
        if (submitted.has(e.id) || !(await eligibility(e, cycle)).eligible) continue
        await notify(e.id, {
          kind: 'REMINDER',
          title: `Submit your ${label} self-assessment`,
          body: `Your self-assessment ${dueText(sd!)}.`,
          tab: 'self',
          dedupeKey: `rem-self:${cycle.id}:${week()}`,
        })
      }
    }

    // --- 360° reviews -----------------------------------------------------------
    const rd = cycle.reviewDeadline
    const pending = await db.review.findMany({
      where: { status: 'PENDING', appraisal: { cycleId: cycle.id, status: 'SUBMITTED' } },
      include: { appraisal: { include: { employee: true } } },
    })
    for (const r of pending) {
      const waited = Math.floor((Date.now() - r.createdAt.getTime()) / DAY)
      if (!(soonOrLate(rd) || waited >= 7)) continue
      await notify(r.reviewerId, {
        kind: 'REMINDER',
        title: `Review for ${r.appraisal.employee.fullName} is waiting`,
        body: `Please complete your ${r.relationship === 'SUPERVISOR' ? 'supervisor' : r.relationship === 'PEER' ? 'colleague' : 'upward'} review of ${r.appraisal.employee.fullName}${rd ? ` — reviews ${dueText(rd)}` : ` (waiting ${waited} days)`}.`,
        tab: r.relationship === 'SUPERVISOR' ? 'manager' : 'subordinate',
        dedupeKey: `rem-review:${r.id}:${week()}`,
      })
    }

    // --- Weekly overdue summary for HR -------------------------------------------
    const overdueReviews = isOverdue(rd) ? pending.length : 0
    const inactiveReviewers = await db.review.count({
      where: { status: 'PENDING', appraisal: { cycleId: cycle.id }, reviewer: { active: false } },
    })
    if (overdueReviews > 0 || inactiveReviewers > 0) {
      await notify(await hrStaffIds(), {
        kind: 'REMINDER',
        title: `${label}: reviews need follow-up`,
        body: `${overdueReviews} overdue review(s)${inactiveReviewers ? `, ${inactiveReviewers} assigned to staff who have left` : ''}. Open the HR dashboard to reassign or skip them.`,
        tab: 'hr',
        dedupeKey: `rem-hr:${cycle.id}:${week()}`,
      })
    }
  }

  // --- Development items due soon or overdue ---------------------------------
  const devDue = await db.developmentAssignment.findMany({
    where: {
      status: { not: 'COMPLETED' },
      employee: { active: true },
      item: { status: 'ACTIVE', category: { not: 'FEEDBACK' }, dueDate: { not: null, lte: new Date(Date.now() + 3 * DAY) } },
    },
    include: { item: true },
  })
  for (const a of devDue) {
    await notify(a.employeeId, {
      kind: 'REMINDER',
      title: `${a.item.required ? 'Required: ' : ''}${a.item.title}`,
      body: `This development item ${dueText(a.item.dueDate!)}. Open My development to update your progress.`,
      tab: 'development',
      dedupeKey: `rem-dev:${a.id}:${week()}`,
    })
  }

  const after = await db.notification.count({ where: { kind: 'REMINDER' } })
  return { ran: true, sent: after - before }
}
