import { db } from '@/lib/db'
import { averageRatings, type Ratings } from '@/lib/constants'
import { getCurrentCycle } from '@/lib/cycles'
import { audit } from '@/lib/audit'
import { isResponse, requireHR } from '@/lib/auth'

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  // Neutralize spreadsheet formulas and quote everything.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}
const csv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '')

// GET /api/hr/export?period=<label>&type=results|payroll — CSV for HR.
//   results  every appraisal of the period with scores, sign-off and raise
//   payroll  finalized raise decisions only (for payroll processing)
export async function GET(request: Request) {
  const session = await requireHR(request)
  if (isResponse(session)) return session
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type') === 'payroll' ? 'payroll' : 'results'
  const period = searchParams.get('period') || (await getCurrentCycle())?.label || ''

  const appraisals = await db.appraisal.findMany({
    where: { period },
    include: { employee: { include: { supervisor: true } }, reviews: true },
    orderBy: { employee: { fullName: 'asc' } },
  })
  const score = (a: (typeof appraisals)[number], rel: string) => {
    const r = a.reviews.find((x) => x.relationship === rel && x.status === 'COMPLETED')
    return r ? averageRatings(JSON.parse(r.ratings || '{}') as Ratings)?.toFixed(2) : ''
  }

  let body: string
  if (type === 'payroll') {
    const rows = appraisals.filter((a) => a.raiseStatus)
    body = csv([
      ['Employee Code', 'Employee', 'Department', 'Period', 'Final Score', 'Proposed Raise %', 'Decision', 'Approved Raise %', 'Monthly Salary', 'Monthly Increase', 'Decided By', 'Decided On', 'Note'],
      ...rows.map((a) => [
        a.employee.code,
        a.employee.fullName,
        a.employee.department,
        period,
        a.finalScore,
        a.proposedRaise,
        a.raiseStatus,
        a.approvedRaise,
        a.employee.salary ?? '',
        a.employee.salary != null && a.approvedRaise != null ? ((a.employee.salary * a.approvedRaise) / 100).toFixed(2) : '',
        a.raiseDecidedBy,
        day(a.raiseDecidedAt),
        a.raiseNote,
      ]),
    ])
  } else {
    body = csv([
      ['Employee Code', 'Employee', 'Position', 'Department', 'Supervisor', 'Period', 'Status', 'Self', 'Supervisor Score', 'Colleague', 'Upward', 'Final Score', 'Overall Rating', 'Proposed Raise %', 'Raise Decision', 'Approved Raise %', 'Discussion Held', 'Employee Response', 'Acknowledged', 'Next-level Sign-off', 'Submitted', 'Completed'],
      ...appraisals.map((a) => [
        a.employee.code,
        a.employee.fullName,
        a.employee.position,
        a.employee.department,
        a.employee.supervisor?.fullName ?? '',
        period,
        a.status,
        averageRatings(JSON.parse(a.selfRatings || '{}') as Ratings)?.toFixed(2) ?? '',
        score(a, 'SUPERVISOR'),
        score(a, 'PEER'),
        score(a, 'SUPERVISEE'),
        a.finalScore,
        a.overallRating ? `Option ${a.overallRating}` : '',
        a.proposedRaise,
        a.raiseStatus ?? '',
        a.approvedRaise ?? '',
        day(a.discussionHeldAt),
        a.employeeResponse ?? '',
        day(a.employeeAcknowledgedAt),
        a.nextLevelApproverName ? `${a.nextLevelApproverName} ${day(a.nextLevelApprovedAt)}` : '',
        day(a.submittedAt),
        day(a.completedAt),
      ]),
    ])
  }
  await audit(session, 'DATA_EXPORTED', period.split(' · ')[0], `${type} CSV (${appraisals.length} appraisal(s))`)
  const name = `inara-${type}-${period.split(' · ')[0].replace(/\s+/g, '-').toLowerCase() || 'export'}.csv`
  return new Response(body, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` },
  })
}
