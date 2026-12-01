import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { finalizeIfDone } from '@/lib/finalize'
import { forbidden, getSession, isResponse, requireHR } from '@/lib/auth'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'

// HR tools for a 360° review that is stuck (reviewer on leave, left the
// organization, or simply not responding):
//   GET  — the employees eligible to take over this review
//   POST { action: 'reassign', reviewerId } — hand the review to someone else
//   POST { action: 'skip' } — withdraw it; the appraisal is scored without it
// The supervisor review can be reassigned (e.g. to an acting supervisor) but
// never skipped: it carries the manager's part of the form.

type Loaded = NonNullable<Awaited<ReturnType<typeof loadReview>>>

async function loadReview(id: string) {
  return db.review.findUnique({
    where: { id },
    include: { appraisal: { include: { employee: true, reviews: true } } },
  })
}

// Who may take over a review, by relationship. People already reviewing this
// appraisal in another role, and the subject themselves, are excluded.
async function eligibleReviewers(review: Loaded) {
  const subject = review.appraisal.employee
  const taken = review.appraisal.reviews.filter((r) => r.status !== 'SKIPPED').map((r) => r.reviewerId)
  const exclude = [...new Set([subject.id, ...taken])]

  const where =
    review.relationship === 'PEER'
      ? subject.supervisorId
        ? { supervisorId: subject.supervisorId }
        : { id: '__none__' }
      : review.relationship === 'SUPERVISEE'
        ? { supervisorId: subject.id }
        : {} // SUPERVISOR: any employee may act as supervisor

  const people = await db.employee.findMany({
    where: { ...where, id: { notIn: exclude }, active: true },
    select: { id: true, code: true, fullName: true, position: true, department: true },
    orderBy: { fullName: 'asc' },
  })
  const open = await db.review.groupBy({
    by: ['reviewerId'],
    where: { reviewerId: { in: people.map((p) => p.id) }, status: 'PENDING' },
    _count: { _all: true },
  })
  const load = new Map(open.map((o) => [o.reviewerId, o._count._all]))
  return people.map((p) => ({ ...p, pendingReviews: load.get(p.id) ?? 0 }))
}

async function guard(request: Request, id: string) {
  const session = await requireHR(request)
  if (isResponse(session)) return session
  const review = await loadReview(id)
  if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 })
  if (review.appraisal.employeeId === session.employeeId)
    return forbidden('You cannot change the reviewers of your own appraisal.')
  if (review.status !== 'PENDING')
    return NextResponse.json({ error: 'Only pending reviews can be reassigned or skipped.' }, { status: 409 })
  if (review.appraisal.status !== 'SUBMITTED')
    return NextResponse.json({ error: 'This appraisal is no longer in review.' }, { status: 409 })
  return review
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const review = await guard(request, id)
  if (isResponse(review)) return review
  return NextResponse.json({ candidates: await eligibleReviewers(review), canSkip: review.relationship !== 'SUPERVISOR' })
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const review = await guard(request, id)
  if (isResponse(review)) return review
  const body = await request.json().catch(() => ({}))
  const session = await getSession(request)

  if (body.action === 'reassign') {
    const reviewerId = String(body.reviewerId ?? '')
    const candidates = await eligibleReviewers(review)
    const target = candidates.find((c) => c.id === reviewerId)
    if (!target)
      return NextResponse.json({ error: 'That person is not eligible to take over this review.' }, { status: 400 })
    const previous = await db.employee.findUnique({ where: { id: review.reviewerId }, select: { fullName: true } })
    await db.review.update({ where: { id }, data: { reviewerId, createdAt: new Date() } })
    const role = review.relationship === 'SUPERVISOR' ? 'supervisor' : review.relationship === 'PEER' ? 'colleague' : 'upward'
    await audit(session, 'REVIEW_REASSIGNED', review.appraisal.employee.fullName, `${role} review: ${previous?.fullName ?? '—'} → ${target.fullName}`)
    await notify(reviewerId, {
      kind: 'REVIEW_ASSIGNED',
      title: `New ${role} review: ${review.appraisal.employee.fullName}`,
      body: `HR assigned you the ${role} review of ${review.appraisal.employee.fullName}${review.relationship === 'SUPERVISOR' ? ' as acting supervisor' : ''}.`,
      tab: review.relationship === 'SUPERVISOR' ? 'manager' : 'subordinate',
    })
    return NextResponse.json({ ok: true, reviewerName: target.fullName, appraisalCompleted: false })
  }

  if (body.action === 'skip') {
    if (review.relationship === 'SUPERVISOR')
      return NextResponse.json(
        { error: 'The supervisor review cannot be skipped — reassign it to an acting supervisor instead.' },
        { status: 400 }
      )
    await db.review.update({ where: { id }, data: { status: 'SKIPPED', completedAt: new Date() } })
    await audit(session, 'REVIEW_SKIPPED', review.appraisal.employee.fullName, `${review.relationship === 'PEER' ? 'colleague' : 'upward'} review skipped`)
    const outcome = await finalizeIfDone(review.appraisalId)
    return NextResponse.json({ ok: true, appraisalCompleted: outcome.completed })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
