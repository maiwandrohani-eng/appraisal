import { NextResponse } from 'next/server'
import { runReminders } from '@/lib/reminders'
import { audit } from '@/lib/audit'
import { isResponse, requireHRorAdmin } from '@/lib/auth'

// POST /api/hr/reminders — send due-soon / overdue reminders now (they also
// run automatically every few hours). Each person gets at most one reminder
// per item per week.
export async function POST(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const result = await runReminders(true)
  await audit(session, 'REMINDERS_SENT', null, `${result.sent} reminder(s)`)
  return NextResponse.json(result)
}
