import { db } from '@/lib/db'
import { isRichHtml, plainSnippet } from '@/lib/rich-text'

export type NotifyKind =
  | 'REVIEW_ASSIGNED'
  | 'GOALS_TO_APPROVE'
  | 'GOALS_DECIDED'
  | 'FEEDBACK'
  | 'CYCLE'
  | 'RESULT'
  | 'SIGNOFF'
  | 'REMINDER'
  | 'HR'

export type NotifyInput = {
  kind: NotifyKind
  title: string
  body: string
  tab?: string // app section to open when clicked
  dedupeKey?: string // skip if a notification with this key already exists
  email?: boolean // also email it (default true)
}

const APP_URL = process.env.APP_URL ?? 'http://localhost:3000'

// In-app notification for one or more employees (inactive employees are
// skipped), plus an email through the outbox.
export async function notify(employeeIds: string | null | undefined | (string | null | undefined)[], input: NotifyInput) {
  const ids = [...new Set((Array.isArray(employeeIds) ? employeeIds : [employeeIds]).filter(Boolean) as string[])]
  if (ids.length === 0) return
  // Formatted text (goal descriptions, comments…) is flattened to one plain line.
  if (isRichHtml(input.title)) input = { ...input, title: plainSnippet(input.title, 300) }
  if (isRichHtml(input.body)) input = { ...input, body: plainSnippet(input.body, 2000) }
  const people = await db.employee.findMany({ where: { id: { in: ids }, active: true }, select: { id: true, email: true } })
  for (const p of people) {
    const key = input.dedupeKey ? `${input.dedupeKey}:${p.id}` : null
    if (key && (await db.notification.findFirst({ where: { dedupeKey: key }, select: { id: true } }))) continue
    await db.notification.create({
      data: { employeeId: p.id, kind: input.kind, title: input.title, body: input.body, tab: input.tab ?? null, dedupeKey: key },
    })
    if (input.email !== false) {
      await queueEmail(p.email, `[INARA Appraisal] ${input.title}`, `${input.body}\n\nOpen the appraisal platform: ${APP_URL}`)
    }
  }
}

// All active HR staff.
export async function hrStaffIds(exclude: string[] = []) {
  const hr = await db.employee.findMany({ where: { isHR: true, active: true, id: { notIn: exclude } }, select: { id: true } })
  return hr.map((h) => h.id)
}

// Every outgoing email is recorded. When SMTP_HOST is configured it is sent
// right away; otherwise it stays in the outbox (visible to the administrator).
export async function queueEmail(to: string, subject: string, body: string) {
  const row = await db.emailOutbox.create({ data: { to, subject, body, status: process.env.SMTP_HOST ? 'QUEUED' : 'SKIPPED' } })
  if (process.env.SMTP_HOST) await sendEmail(row.id).catch(() => undefined)
  return row
}

async function sendEmail(id: string) {
  const row = await db.emailOutbox.findUnique({ where: { id } })
  if (!row) return
  try {
    const nodemailer = await import('nodemailer')
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
    await transport.sendMail({ from: process.env.SMTP_FROM ?? 'appraisal@inara.org', to: row.to, subject: row.subject, text: row.body })
    await db.emailOutbox.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), error: null } })
  } catch (err) {
    await db.emailOutbox.update({ where: { id }, data: { status: 'FAILED', error: (err as Error).message.slice(0, 500) } })
  }
}
