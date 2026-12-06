'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Bell, CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, formatDate } from '@/lib/client'
import { cn } from '@/lib/utils'
import { trMessage } from '@/lib/i18n'

type Note = { id: string; kind: string; title: string; body: string; tab: string | null; read: boolean; createdAt: string }

const KIND_DOT: Record<string, string> = {
  REMINDER: 'bg-amber-400',
  HR: 'bg-red-500',
  FEEDBACK: 'bg-inara-cyan',
  RESULT: 'bg-emerald-500',
  SIGNOFF: 'bg-brand-500',
}

// Header bell: in-app notifications, polled every minute (the poll also lets
// the server run reminders and the daily backup). Clicking one opens the
// relevant section and marks it read.
export function NotificationBell({ onNavigate, refreshKey }: { onNavigate: (tab: string) => void; refreshKey: number }) {
  const t = useTranslations('notifications')
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Note[]>([])
  const [unread, setUnread] = useState(0)

  const load = useCallback(async () => {
    try {
      const res = await api<{ notifications: Note[]; unread: number }>('/api/notifications')
      setItems(res.notifications)
      setUnread(res.unread)
    } catch {
      /* the bell is best-effort */
    }
  }, [])

  useEffect(() => {
    load()
    const timer = window.setInterval(load, 60_000)
    return () => window.clearInterval(timer)
  }, [load, refreshKey])

  async function markRead(body: Record<string, unknown>) {
    await api('/api/notifications', { method: 'POST', body: JSON.stringify(body) }).catch(() => undefined)
    load()
  }

  function openItem(n: Note) {
    if (!n.read) markRead({ ids: [n.id] })
    if (n.tab) onNavigate(n.tab)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="relative h-10" aria-label={t('open')}>
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -end-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-[11px] font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">{t('title')}</p>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => markRead({ all: true })}>
              <CheckCheck className="me-1 h-3.5 w-3.5" /> {t('markAll')}
            </Button>
          )}
        </div>
        <div className="inara-scroll max-h-[26rem] overflow-y-auto">
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="divide-y">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={cn('flex w-full gap-2.5 px-3 py-2.5 text-start hover:bg-muted/60', !n.read && 'bg-brand-50/60')}
                  >
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : (KIND_DOT[n.kind] ?? 'bg-brand-500'))} />
                    <span className="min-w-0">
                      <span className={cn('block text-sm', !n.read && 'font-semibold')}>{trMessage(n.title)}</span>
                      <span className="block text-xs text-muted-foreground">{trMessage(n.body)}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{formatDate(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
