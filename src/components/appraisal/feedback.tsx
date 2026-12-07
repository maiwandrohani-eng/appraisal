'use client'

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { EyeOff, Flag, Inbox, MessageSquareHeart, Reply, Send, ShieldAlert, UserRound, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RichTextEditor } from '@/components/ui/rich-text-editor'
import { RichText } from '@/components/ui/rich-text'
import { plainLength } from '@/lib/rich-text'
import { useToast } from '@/hooks/use-toast'
import { api, formatDate } from '@/lib/client'
import { cn } from '@/lib/utils'
import { EmptyState, Initials, type EmployeeDTO } from './shared'
import { PersonPicker } from './person-picker'
import { tr, localizedRecord } from '@/lib/i18n'

type Person = { id: string; fullName: string; position: string; department: string }
type Message = {
  id: string
  author: 'SENDER' | 'RECIPIENT'
  body: string
  copies: { supervisor: string | null; hr: boolean; ceo: string | null }
  createdAt: string
}
type ReceivedThread = { id: string; createdAt: string; updatedAt: string; messages: Message[]; unread?: boolean; reportedAt?: string | null; reportNote?: string | null }
type SentThread = ReceivedThread & { recipient: Person; recipientSupervisorId: string | null }
type CopiedThread = ReceivedThread & { recipient: Person; copiedAs: string[]; sender: Person | null }
type FeedbackData = {
  me: { isHR: boolean }
  ceo: { id: string; fullName: string } | null
  received: ReceivedThread[]
  sent: SentThread[]
  copied: CopiedThread[]
}
type Copies = { copySupervisor: boolean; copyHR: boolean; copyCEO: boolean }
const NO_COPIES: Copies = { copySupervisor: false, copyHR: false, copyCEO: false }

const COPIED_AS: Record<string, string> = localizedRecord({ SUPERVISOR: 'their supervisor', HR: 'HR', CEO: 'CEO', REPORTED: 'HR (reported by the recipient)' })

// ------------------------------------------------------------------
// Feedback tab — anonymous feedback to anyone in the organization,
// separate from the 360° appraisal. The recipient never sees who
// wrote it; the writer can copy the recipient's supervisor, HR and/or
// the CEO. Both sides can reply; the writer stays anonymous.
// ------------------------------------------------------------------
export function FeedbackTab({ me, directory, refreshKey }: { me: EmployeeDTO; directory: EmployeeDTO[]; refreshKey: number }) {
  const { toast } = useToast()
  const [data, setData] = useState<FeedbackData | null>(null)
  const [view, setView] = useState('received')

  const load = useCallback(async () => {
    try {
      const res = await api<FeedbackData>('/api/feedback')
      setData(res)
      // Mark what is now on screen as read (the "New" markers stay for this visit).
      const unread = [...res.received, ...res.sent, ...res.copied].filter((t) => t.unread).map((t) => t.id)
      if (unread.length) api('/api/feedback/read', { method: 'POST', body: JSON.stringify({ ids: unread }) }).catch(() => undefined)
    } catch (err) {
      toast({ title: tr('Could not load feedback'), description: (err as Error).message, variant: 'destructive' })
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load, refreshKey, me.id])

  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <MessageSquareHeart className="h-5 w-5 text-brand-700" />
          {tr('Feedback')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('Give anyone in the organization feedback — appreciation or something to improve. It is anonymous and separate from the appraisal: it is never scored.')}
        </p>
      </div>

      <GiveFeedback me={me} directory={directory} ceo={data.ceo} onSent={() => { load(); setView('sent') }} />

      <Tabs value={view} onValueChange={setView} className="gap-4">
        <TabsList>
          <TabsTrigger value="received" className="gap-1.5">
            <Inbox className="h-4 w-4" /> {tr('Received ({received})', { received: data.received.length })}
          </TabsTrigger>
          <TabsTrigger value="sent" className="gap-1.5">
            <Send className="h-4 w-4" /> {tr('Sent ({sent})', { sent: data.sent.length })}
          </TabsTrigger>
          {data.copied.length > 0 && (
            <TabsTrigger value="copied" className="gap-1.5">
              <Users className="h-4 w-4" /> {tr('Copied to me ({copied})', { copied: data.copied.length })}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="received" className="space-y-3">
          {data.received.length === 0 ? (
            <EmptyState icon={<Inbox />} title={tr('No feedback yet')} description={tr('Feedback colleagues send you appears here, without their names.')} />
          ) : (
            data.received.map((t) => (
              <ThreadCard
                key={t.id}
                unread={t.unread}
                title={tr('Feedback from an anonymous colleague')}
                subtitle={tr("Received {x}", { x: formatDate(t.createdAt) })}
                notice={
                  t.reportedAt ? (
                    <p className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <Flag className="h-4 w-4 shrink-0" /> {tr('You reported this to HR on {reportedAt}. HR can see who sent it.', { reportedAt: formatDate(t.reportedAt) })}
                    </p>
                  ) : (
                    <ReportButton threadId={t.id} onDone={load} />
                  )
                }
                messages={t.messages}
                labelFor={(m) => (m.author === 'SENDER' ? tr('Anonymous colleague') : tr('You'))}
                mine={(m) => m.author === 'RECIPIENT'}
                reply={{
                  threadId: t.id,
                  supervisorName: me.supervisorId ? me.supervisorName : null,
                  ceo: data.ceo && data.ceo.id !== me.id ? data.ceo : null,
                  hint: tr('Your reply goes to the person who wrote this — you still won’t see who they are.'),
                  onSent: load,
                }}
              />
            ))
          )}
        </TabsContent>

        <TabsContent value="sent" className="space-y-3">
          {data.sent.length === 0 ? (
            <EmptyState icon={<Send />} title={tr('You haven\'t sent feedback')} description={tr('Feedback you give stays anonymous to the person.')} />
          ) : (
            data.sent.map((t) => {
              const supervisorName = directory.find((e) => e.id === t.recipientSupervisorId)?.fullName ?? null
              return (
                <ThreadCard
                  key={t.id}
                  unread={t.unread}
                  title={tr("To {x}", { x: t.recipient.fullName })}
                  subtitle={tr('{position} · sent {createdAt} · they don\'t see your name', { position: t.recipient.position, createdAt: formatDate(t.createdAt) })}
                  messages={t.messages}
                  labelFor={(m) => (m.author === 'SENDER' ? tr('You (anonymous)') : t.recipient.fullName)}
                  mine={(m) => m.author === 'SENDER'}
                  reply={{
                    threadId: t.id,
                    supervisorName: t.recipientSupervisorId && t.recipientSupervisorId !== me.id ? supervisorName : null,
                    ceo: data.ceo && data.ceo.id !== me.id && data.ceo.id !== t.recipient.id ? data.ceo : null,
                    hint: tr('You stay anonymous in your reply.'),
                    onSent: load,
                  }}
                />
              )
            })
          )}
        </TabsContent>

        <TabsContent value="copied" className="space-y-3">
          {data.copied.map((t) => (
            <ThreadCard
              key={t.id}
              unread={t.unread}
              title={tr('Feedback to {fullName}', { fullName: t.recipient.fullName })}
              subtitle={tr('You were copied as {map} · only the messages you were copied on are shown', { map: t.copiedAs.map((a) => COPIED_AS[a] ?? a).join(' and ') })}
              notice={
                t.sender ? (
                  <div className="space-y-1.5">
                  {t.reportedAt && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                      <p className="flex items-center gap-1.5">
                        <Flag className="h-4 w-4 shrink-0" />
                        {tr('Reported as inappropriate by {fullName} on {reportedAt}', { fullName: t.recipient.fullName, reportedAt: formatDate(t.reportedAt) })}
                        {tr('. The whole conversation is shown.')}
                      </p>
                      {t.reportNote && <RichText value={t.reportNote} className="mt-1 border-s-2 border-red-300 ps-2" />}
                    </div>
                  )}
                  <p className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    {tr('Written by')} <span className="font-semibold">{t.sender.fullName}</span> {tr('({position}). Visible to HR only, to handle misuse — never share it with {fullName}.', { position: t.sender.position, fullName: t.recipient.fullName })}
                  </p>
                  </div>
                ) : null
              }
              messages={t.messages}
              labelFor={(m) => (m.author === 'SENDER' ? (t.sender ? tr('{fullName} (anonymous to others)', { fullName: t.sender.fullName }) : tr('Anonymous colleague')) : t.recipient.fullName)}
              mine={() => false}
            />
          ))}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function GiveFeedback({
  me,
  directory,
  ceo,
  onSent,
}: {
  me: EmployeeDTO
  directory: EmployeeDTO[]
  ceo: { id: string; fullName: string } | null
  onSent: () => void
}) {
  const { toast } = useToast()
  const [recipientId, setRecipientId] = useState('')
  const [body, setBody] = useState('')
  const [copies, setCopies] = useState<Copies>(NO_COPIES)
  const [busy, setBusy] = useState(false)

  const people = useMemo(() => directory.filter((e) => e.id !== me.id).sort((a, b) => a.fullName.localeCompare(b.fullName)), [directory, me.id])
  const recipient = people.find((p) => p.id === recipientId) ?? null
  const supervisorName = recipient?.supervisorId && recipient.supervisorId !== me.id ? recipient.supervisorName : null
  const ceoOption = ceo && recipient && ceo.id !== me.id && ceo.id !== recipient.id ? ceo : null

  function choose(id: string) {
    setRecipientId(id)
    setCopies(NO_COPIES)
  }

  async function send() {
    setBusy(true)
    try {
      await api('/api/feedback', { method: 'POST', body: JSON.stringify({ recipientId, body, ...copies }) })
      toast({ title: tr('Feedback sent to {fullName}', { fullName: recipient?.fullName }), description: tr('They will not see your name.') })
      setBody('')
      setRecipientId('')
      setCopies(NO_COPIES)
      onSent()
    } catch (err) {
      toast({ title: tr('Could not send feedback'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <h3 className="font-bold">{tr('Give feedback')}</h3>
        <div className="space-y-1.5">
          <Label>{tr('To *')}</Label>
          <div className="sm:w-96">
            <PersonPicker people={people} value={recipientId} onChange={choose} placeholder={tr('Search anyone in the organization…')} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fb-body">{tr('Your feedback *')}</Label>
          <RichTextEditor
            id="fb-body"
            rows={4}
            value={body}
            onChange={setBody}
            placeholder={tr('Be specific and respectful: what happened, the impact, and what you\'d appreciate or suggest.')}
          />
        </div>
        {recipient && (
          <CopyOptions
            copies={copies}
            onChange={setCopies}
            supervisorName={supervisorName}
            ceo={ceoOption}
            whose={tr('{x}\'s supervisor', { x: recipient.fullName.split(' ')[0] })}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <EyeOff className="h-3.5 w-3.5 shrink-0" />
            {tr('Your name is never shown to the person, their supervisor or the CEO. HR sees who wrote it only when you copy HR, to handle misuse.')}
          </p>
          <Button disabled={busy || !recipient || plainLength(body) < 10} onClick={send}>
            <Send className="me-1.5 h-4 w-4" /> {tr('Send anonymously')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function CopyOptions({
  copies,
  onChange,
  supervisorName,
  ceo,
  whose,
}: {
  copies: Copies
  onChange: (c: Copies) => void
  supervisorName: string | null
  ceo: { fullName: string } | null
  whose: string
}) {
  const id = useId()
  const box = (key: keyof Copies, label: string, idPrefix: string) => (
    <label key={key} htmlFor={`${idPrefix}-${key}`} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
      <Checkbox id={`${idPrefix}-${key}`} checked={copies[key]} onCheckedChange={(v) => onChange({ ...copies, [key]: v === true })} />
      {label}
    </label>
  )
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium">{tr('Copy (optional) — leave all unticked to send it only to the person')}</p>
      <div className="flex flex-wrap gap-2">
        {supervisorName && box('copySupervisor', `${whose} (${supervisorName})`, id)}
        {box('copyHR', 'HR', id)}
        {ceo && box('copyCEO', tr('CEO ({fullName})', { fullName: ceo.fullName }), id)}
      </div>
    </div>
  )
}

function ThreadCard({
  unread,
  title,
  subtitle,
  notice,
  messages,
  labelFor,
  mine,
  reply,
}: {
  unread?: boolean
  title: string
  subtitle: string
  notice?: React.ReactNode
  messages: Message[]
  labelFor: (m: Message) => string
  mine: (m: Message) => boolean
  reply?: {
    threadId: string
    supervisorName: string | null
    ceo: { fullName: string } | null
    hint: string
    onSent: () => void
  }
}) {
  const { toast } = useToast()
  const [replying, setReplying] = useState(false)
  const [body, setBody] = useState('')
  const [copies, setCopies] = useState<Copies>(NO_COPIES)
  const [busy, setBusy] = useState(false)

  async function send() {
    if (!reply) return
    setBusy(true)
    try {
      await api(`/api/feedback/${reply.threadId}`, { method: 'POST', body: JSON.stringify({ body, ...copies }) })
      toast({ title: tr('Reply sent') })
      setBody('')
      setCopies(NO_COPIES)
      setReplying(false)
      reply.onSent()
    } catch (err) {
      toast({ title: tr('Could not send reply'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4 sm:p-5">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            {title}
            {unread && <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">{tr('New')}</span>}
          </p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {notice}
        <ol className="space-y-2">
          {messages.map((m) => {
            const own = mine(m)
            const label = labelFor(m)
            const copied = [
              m.copies.supervisor && tr('{supervisor} (supervisor)', { supervisor: m.copies.supervisor }),
              m.copies.hr && 'HR',
              m.copies.ceo && tr('{ceo} (CEO)', { ceo: m.copies.ceo }),
            ].filter(Boolean)
            return (
              <li key={m.id} className={cn('rounded-xl border p-3', own ? 'ms-6 bg-brand-50/60' : 'me-6 bg-card')}>
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  {m.author === 'SENDER' && !label.includes('(anonymous to others)') ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted">
                      <UserRound className="h-3.5 w-3.5 text-muted-foreground" />
                    </span>
                  ) : (
                    <Initials name={label === 'You' ? 'You' : label} size="sm" />
                  )}
                  <span className="text-sm font-semibold">{label}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(m.createdAt)}</span>
                </div>
                <RichText value={m.body} className="text-sm" />
                {copied.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">{tr('Copied: {copied}', { copied: copied.join(', ') })}</p>}
              </li>
            )
          })}
        </ol>
        {reply &&
          (replying ? (
            <div className="space-y-2 rounded-lg bg-muted/40 p-3">
              <RichTextEditor rows={3} value={body} onChange={setBody} className="bg-background" placeholder={tr('Write your reply…')} />
              <CopyOptions copies={copies} onChange={setCopies} supervisorName={reply.supervisorName} ceo={reply.ceo} whose={tr('Supervisor')} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{reply.hint}</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setReplying(false)} disabled={busy}>
                    {tr('Cancel')}
                  </Button>
                  <Button size="sm" onClick={send} disabled={busy || plainLength(body) < 10}>
                    <Send className="me-1.5 h-3.5 w-3.5" /> {tr('Send reply')}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setReplying(true)}>
              <Reply className="me-1.5 h-3.5 w-3.5" /> {tr('Reply')}
            </Button>
          ))}
      </CardContent>
    </Card>
  )
}

// Recipient reports feedback as abusive / inappropriate — HR then sees the
// whole conversation and who sent it.
function ReportButton({ threadId, onDone }: { threadId: string; onDone: () => void }) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function report() {
    setBusy(true)
    try {
      await api(`/api/feedback/${threadId}/report`, { method: 'POST', body: JSON.stringify({ note }) })
      toast({ title: tr('Reported to HR'), description: tr('HR will review it. The sender is not told.') })
      setOpen(false)
      onDone()
    } catch (err) {
      toast({ title: tr('Could not report'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => setOpen(true)}>
          <Flag className="me-1 h-3.5 w-3.5" /> {tr('Report to HR')}
        </Button>
      </div>
    )
  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <p className="text-xs text-amber-900">
        {tr('Report this feedback if it is abusive, discriminatory or otherwise inappropriate. HR will see the conversation and who sent it.')}
      </p>
      <RichTextEditor rows={2} value={note} onChange={setNote} className="bg-background" placeholder={tr('What is the problem? (optional)')} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          {tr('Cancel')}
        </Button>
        <Button size="sm" onClick={report} disabled={busy}>
          <Flag className="me-1.5 h-3.5 w-3.5" /> {tr('Report')}
        </Button>
      </div>
    </div>
  )
}
