'use client'

import { useEffect, useState } from 'react'
import { Calculator, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'
import { cn } from '@/lib/utils'
import { tr, localizedList } from '@/lib/i18n'

type Weights = { supervisor: number; peer: number; supervisee: number; self: number }
type Band = { minScore: number; raise: number }
type Scoring = { weights: Weights; raiseBands: Band[] }

const WEIGHT_FIELDS: { key: keyof Weights; label: string }[] = localizedList([
  { key: 'supervisor', label: 'Supervisor' },
  { key: 'peer', label: 'Colleague' },
  { key: 'supervisee', label: 'Direct report (upward)' },
  { key: 'self', label: 'Self-assessment' },
], ['label'])

// Administrator: the scoring weights and the final score → raise table.
export function ScoringSettings() {
  const { toast } = useToast()
  const [cfg, setCfg] = useState<Scoring | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api<{ scoring: Scoring }>('/api/settings').then((s) => setCfg(s.scoring)).catch(() => undefined)
  }, [])
  if (!cfg) return null

  const total = Object.values(cfg.weights).reduce((a, b) => a + (Number(b) || 0), 0)
  const setWeight = (k: keyof Weights, v: string) => setCfg((c) => c && { ...c, weights: { ...c.weights, [k]: Number(v) } })
  const setBand = (i: number, k: keyof Band, v: string) =>
    setCfg((c) => c && { ...c, raiseBands: c.raiseBands.map((b, j) => (j === i ? { ...b, [k]: Number(v) } : b)) })

  async function save() {
    setSaving(true)
    try {
      const res = await api<{ scoring: Scoring }>('/api/settings', { method: 'PUT', body: JSON.stringify({ scoring: cfg }) })
      setCfg(res.scoring)
      toast({ title: tr('Scoring settings saved'), description: tr('They apply to appraisals finalized from now on.') })
    } catch (err) {
      toast({ title: tr('Could not save'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  async function recalculate() {
    if (!window.confirm(tr('Recalculate the current period’s completed appraisals that have no raise decision yet, using these settings?'))) return
    try {
      const res = await api<{ updated: number; checked: number }>('/api/settings/recalculate', { method: 'POST' })
      toast({ title: tr('{updated} of {checked} appraisal(s) updated', { updated: res.updated, checked: res.checked }), description: tr('Decided raises were not changed.') })
    } catch (err) {
      toast({ title: tr('Could not recalculate'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  return (
    <Card>
      <CardContent className="space-y-5 p-5 text-sm">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Calculator className="h-4 w-4 text-brand-700" /> {tr('Scoring & raise proposals')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tr('Changes apply to appraisals finalized from now on. When a perspective doesn’t apply (e.g. no direct reports), the remaining weights are scaled up proportionally.')}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Weights (%)')}</p>
          <div className="grid gap-3 sm:grid-cols-4">
            {WEIGHT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={`w-${f.key}`} className="text-xs">{f.label}</Label>
                <Input id={`w-${f.key}`} type="number" min={0} max={100} value={cfg.weights[f.key]} onChange={(e) => setWeight(f.key, e.target.value)} />
              </div>
            ))}
          </div>
          <p className={cn('text-xs', total === 100 ? 'text-muted-foreground' : 'font-medium text-red-600')}>
            {tr('Total: {total}%', { total: total })} {total === 100 ? '✓' : tr('— must be exactly 100%')}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Raise proposal by final score (out of 5)')}</p>
          <div className="space-y-2">
            {cfg.raiseBands.map((b, i) => {
              const next = cfg.raiseBands[i + 1]
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-16 text-xs text-muted-foreground">{tr('Score from')}</span>
                  <Input
                    type="number"
                    step={0.1}
                    min={0}
                    max={5}
                    className="w-24"
                    value={b.minScore}
                    disabled={i === 0}
                    onChange={(e) => setBand(i, 'minScore', e.target.value)}
                    aria-label={tr('Band {x} minimum score', { x: i + 1 })}
                  />
                  <span className="w-24 text-xs text-muted-foreground">{next ? tr('to below {minScore}', { minScore: next.minScore }) : tr('and above')}</span>
                  <span className="text-xs text-muted-foreground">{tr('→ raise')}</span>
                  <Input
                    type="number"
                    step={0.5}
                    min={0}
                    max={20}
                    className="w-24"
                    value={b.raise}
                    onChange={(e) => setBand(i, 'raise', e.target.value)}
                    aria-label={tr('Band {x} raise percent', { x: i + 1 })}
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                  {i > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={tr('Remove band')}
                      onClick={() => setCfg((c) => c && { ...c, raiseBands: c.raiseBands.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
          {cfg.raiseBands.length < 10 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setCfg((c) => {
                  if (!c) return c
                  const last = c.raiseBands[c.raiseBands.length - 1]
                  return { ...c, raiseBands: [...c.raiseBands, { minScore: Math.min(5, last.minScore + 0.5), raise: last.raise + 1 }] }
                })
              }
            >
              <Plus className="me-1 h-4 w-4" /> {tr('Add band')}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{tr('HR can still adjust any proposal (up to the highest raise above) or defer it, with a reason.')}</p>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
          <Button variant="outline" size="sm" onClick={recalculate}>
            <RefreshCw className="me-1.5 h-4 w-4" /> {tr('Recalculate undecided results')}
          </Button>
          <Button size="sm" onClick={save} disabled={saving || total !== 100}>
            {tr('Save scoring settings')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
