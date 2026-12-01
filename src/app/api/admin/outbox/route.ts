import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isResponse, requireAdmin } from '@/lib/auth'

// GET /api/admin/outbox — recent outgoing emails and their delivery status
// (administrator only). Without SMTP configured, emails are recorded as
// SKIPPED so the administrator can see what would have been sent.
export async function GET(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const emails = await db.emailOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
  // Password-reset tokens are hidden: reading the outbox must not let anyone
  // take over an account.
  const safe = emails.map((e) => ({ ...e, body: e.body.replace(/reset=[a-f0-9]+/g, 'reset=••••••••') }))
  return NextResponse.json({ smtpConfigured: !!process.env.SMTP_HOST, emails: safe })
}
