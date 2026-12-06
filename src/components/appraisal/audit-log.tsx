'use client'

import { useCallback, useEffect, useState } from 'react'
import { ScrollText, Search } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/client'
import { EmptyState } from './shared'
import { dateLocale, tr, trPeriod } from '@/lib/i18n'

type Entry = { id: string; actorName: string; actorRole: string; action: string; target: string | null; details: string | null; createdAt: string }

const pretty = (a: string) => tr(a.charAt(0) + a.slice(1).toLowerCase().replace(/_/g, ' '))
const when = (d: string) =>
  new Date(d).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Who did what — decisions that affect people and pay (HR and administrators).
export function AuditLog({ refreshKey }: { refreshKey: number }) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [actions, setActions] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [action, setAction] = useState('ALL')

  const load = useCallback(async () => {
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    if (action !== 'ALL') params.set('action', action)
    const res = await api<{ entries: Entry[]; actions: string[] }>(`/api/audit?${params}`)
    setEntries(res.entries)
    setActions(res.actions)
  }, [q, action])

  useEffect(() => {
    const t = window.setTimeout(() => load().catch(() => setEntries([])), 250)
    return () => window.clearTimeout(t)
  }, [load, refreshKey])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <ScrollText className="h-5 w-5 text-brand-700" />
          {tr('Audit log')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr('A permanent record of decisions: reassigned and skipped reviews, goal approvals, cycle changes, sign-offs, raise decisions, directory changes, exports and backups.')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" placeholder={tr('Search person, subject or details…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="w-full sm:w-64" aria-label={tr('Action')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{tr('All actions')}</SelectItem>
            {actions.map((a) => (
              <SelectItem key={a} value={a}>
                {pretty(a)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {!entries ? (
        <div className="h-48 animate-pulse rounded-xl bg-muted" />
      ) : entries.length === 0 ? (
        <EmptyState icon={<ScrollText />} title={tr('No entries')} description={tr('Nothing matches this search.')} />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('When')}</TableHead>
                  <TableHead>{tr('Who')}</TableHead>
                  <TableHead>{tr('Action')}</TableHead>
                  <TableHead>{tr('Subject')}</TableHead>
                  <TableHead>{tr('Details')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{when(e.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {e.actorName} <span className="text-xs text-muted-foreground">· {tr(e.actorRole === 'HR' ? 'HR' : e.actorRole === 'ADMIN' ? 'Admin' : 'Employee')}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm font-medium">{pretty(e.action)}</TableCell>
                    <TableCell className="text-sm">{e.target ? trPeriod(e.target) : '—'}</TableCell>
                    <TableCell className="max-w-md text-xs text-muted-foreground">{trPeriod(e.details)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
