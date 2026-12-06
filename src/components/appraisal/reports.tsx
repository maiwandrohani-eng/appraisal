'use client'

import { useEffect, useRef, useState } from 'react'
import { BarChart3, Download } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/client'
import { EmptyState } from './shared'
import { tr, trPeriod } from '@/lib/i18n'

type ReportData = {
  period: string | null
  byDepartment: { department: string; eligible: number; submitted: number; completed: number; completionRate: number; avgScore: number | null }[]
  trend: { period: string; completed: number; avgScore: number | null; avgRaise: number | null }[]
  distribution: { band: string; count: number }[]
  totals: { eligible: number; completed: number; disagreements: number }
}

// Single-series charts: one brand hue; text stays in text colors.
const MARK = '#287d6e' // brand-700 (teal)
const GRID = 'oklch(0.915 0.008 175)'
const AXIS = { fontSize: 12, fill: 'oklch(0.50 0.015 195)' }
const tooltipStyle = { borderRadius: 8, border: '1px solid oklch(0.915 0.008 175)', fontSize: 12 }

// Measures its box and redraws the chart at that exact size (more reliable
// than auto-sizing when the layout settles after the first render).
function Sized({ children }: { children: (width: number, height: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} className="h-full w-full">
      {size.w > 0 && size.h > 0 ? children(size.w, size.h) : null}
    </div>
  )
}

// Download a CSV export from an authenticated API route.
export async function downloadCsv(path: string, fallbackName: string) {
  const res = await fetch(path, { cache: 'no-store' })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? tr('Export failed'))
  const name = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export function Reports({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<ReportData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<ReportData>('/api/hr/reports')
      .then(setData)
      .catch((e) => setError((e as Error).message))
  }, [refreshKey])

  if (error) return <EmptyState icon={<BarChart3 />} title={tr('Reports unavailable')} description={error} />
  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-muted" />
  const short = data.period ? trPeriod(data.period.split(' · ')[0]) : '—'
  const exportQuery = data.period ? `?period=${encodeURIComponent(data.period)}` : ''

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <BarChart3 className="h-5 w-5 text-brand-700" />
            {tr('Reports — {short}', { short: short })}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{tr('Completion and results by department, and trends across appraisal periods.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => downloadCsv(`/api/hr/export${exportQuery}`, 'results.csv')}>
            <Download className="me-1.5 h-4 w-4" /> {tr('Results CSV')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => downloadCsv(`/api/hr/export${exportQuery}${exportQuery ? '&' : '?'}type=payroll`, 'payroll.csv')}
          >
            <Download className="me-1.5 h-4 w-4" /> {tr('Payroll CSV')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          [tr('Appraised this period'), data.totals.eligible],
          [tr('Completed'), `${data.totals.completed} (${data.totals.eligible ? Math.round((data.totals.completed / data.totals.eligible) * 100) : 0}%)`],
          [tr('Employees who disagree'), data.totals.disagreements],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="text-2xl font-bold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <h3 className="mb-3 font-semibold">{tr('Completion by department (%)')}</h3>
            <div className="h-64">
              <Sized>{(w, h) => (
                <BarChart width={w} height={h} data={data.byDepartment} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke={GRID} />
                  <XAxis type="number" domain={[0, 100]} tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="department" width={150} tick={AXIS} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'oklch(0.96 0.015 175)' }}
                    contentStyle={tooltipStyle}
                    formatter={(v: number, _n, p) => [`${v}% (${p.payload.completed}/${p.payload.eligible})`, tr('Completed')]}
                  />
                  <Bar isAnimationActive={false} dataKey="completionRate" fill={MARK} radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              )}</Sized>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <h3 className="mb-3 font-semibold">{tr('Average final score by period')}</h3>
            <div className="h-64">
              {data.trend.every((t) => t.avgScore == null) ? (
                <p className="text-sm text-muted-foreground">{tr('No completed appraisals yet.')}</p>
              ) : (
                <Sized>{(w, h) => (
                  <LineChart width={w} height={h} data={data.trend} margin={{ left: 0, right: 16, top: 8 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="period" tick={AXIS} axisLine={false} tickLine={false} />
                    <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={AXIS} axisLine={false} tickLine={false} width={28} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number, _n, p) => [tr('{v} / 5 · {completed} completed · avg raise {x}%', { v: v, completed: p.payload.completed, x: p.payload.avgRaise ?? '—' }), tr('Average score')]}
                    />
                    <Line isAnimationActive={false} type="monotone" dataKey="avgScore" stroke={MARK} strokeWidth={2} dot={{ r: 4, fill: MARK, stroke: '#fff', strokeWidth: 2 }} connectNulls />
                  </LineChart>
                )}</Sized>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardContent className="p-5">
            <h3 className="mb-3 font-semibold">{tr('Distribution of final scores — {short}', { short: short })}</h3>
            <div className="h-56">
              <Sized>{(w, h) => (
                <BarChart width={w} height={h} data={data.distribution} margin={{ left: 0, right: 16 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="band" tick={AXIS} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} width={28} />
                  <Tooltip cursor={{ fill: 'oklch(0.96 0.015 175)' }} contentStyle={tooltipStyle} formatter={(v: number) => [v, tr('Employees')]} />
                  <Bar isAnimationActive={false} dataKey="count" fill={MARK} radius={[4, 4, 0, 0]} barSize={40} />
                </BarChart>
              )}</Sized>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Department')}</TableHead>
                <TableHead className="text-end">{tr('Appraised')}</TableHead>
                <TableHead className="text-end">{tr('Submitted')}</TableHead>
                <TableHead className="text-end">{tr('Completed')}</TableHead>
                <TableHead className="text-end">{tr('Completion')}</TableHead>
                <TableHead className="text-end">{tr('Avg score')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.byDepartment.map((d) => (
                <TableRow key={d.department}>
                  <TableCell className="font-medium">{d.department}</TableCell>
                  <TableCell className="text-end tabular-nums">{d.eligible}</TableCell>
                  <TableCell className="text-end tabular-nums">{d.submitted}</TableCell>
                  <TableCell className="text-end tabular-nums">{d.completed}</TableCell>
                  <TableCell className="text-end tabular-nums">{d.completionRate}%</TableCell>
                  <TableCell className="text-end tabular-nums">{d.avgScore?.toFixed(2) ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
