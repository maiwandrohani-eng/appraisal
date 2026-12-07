import { db } from '@/lib/db'
import { plainLength } from '@/lib/rich-text'
import { getCeo } from '@/lib/settings'
import { hrStaffIds, notify } from '@/lib/notify'

export const FEEDBACK_MIN = 10
export const FEEDBACK_MAX = 4000

type Flags = { copySupervisor?: unknown; copyHR?: unknown; copyCEO?: unknown }

// Resolve who a message copies, fixed at the time of writing. Nobody is ever
// "copied" on their own message, and the recipient is never copied as CEO.
export async function resolveCopies(recipientId: string, authorId: string, flags: Flags) {
  const recipient = await db.employee.findUnique({ where: { id: recipientId }, select: { supervisorId: true } })
  const ceo = await getCeo()
  const supervisorId = recipient?.supervisorId ?? null
  const copySupervisor = flags.copySupervisor === true && !!supervisorId && supervisorId !== authorId
  const copyCEO = flags.copyCEO === true && !!ceo && ceo.id !== authorId && ceo.id !== recipientId
  return {
    copySupervisor,
    copiedSupervisorId: copySupervisor ? supervisorId : null,
    copyHR: flags.copyHR === true,
    copyCEO,
    copiedCeoId: copyCEO ? ceo!.id : null,
  }
}

export function validateBody(raw: unknown): { ok: true; body: string } | { ok: false; error: string } {
  const body = String(raw ?? '').trim()
  const visible = plainLength(body)
  if (visible < FEEDBACK_MIN) return { ok: false, error: `Please write at least ${FEEDBACK_MIN} characters.` }
  if (visible > FEEDBACK_MAX || body.length > FEEDBACK_MAX * 4) return { ok: false, error: `Please keep it under ${FEEDBACK_MAX} characters.` }
  return { ok: true, body }
}

// Notify the other participant and anyone copied — never naming the sender.
export async function notifyFeedback(opts: {
  recipientId: string
  authorId: string
  toId: string
  copies: { copiedSupervisorId: string | null; copiedCeoId: string | null; copyHR: boolean }
  isNew: boolean
  recipientName: string
}) {
  const toRecipient = opts.toId === opts.recipientId
  await notify(opts.toId, {
    kind: 'FEEDBACK',
    title: opts.isNew ? 'You received anonymous feedback' : toRecipient ? 'New message on feedback you received' : `${opts.recipientName} replied to your feedback`,
    body: opts.isNew ? 'A colleague sent you feedback. Open the Feedback section to read it.' : 'Open the Feedback section to read the new message.',
    tab: 'feedback',
  })
  const copied = [opts.copies.copiedSupervisorId, opts.copies.copiedCeoId]
  if (opts.copies.copyHR) copied.push(...(await hrStaffIds([opts.recipientId, opts.authorId])))
  await notify(
    copied.filter((id) => id && id !== opts.authorId && id !== opts.toId),
    {
      kind: 'FEEDBACK',
      title: `You were copied on feedback to ${opts.recipientName}`,
      body: 'Open the Feedback section (Copied to me) to read it.',
      tab: 'feedback',
    }
  )
}
