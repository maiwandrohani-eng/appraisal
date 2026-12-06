'use client'

import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileUp, Info, Loader2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/client'
import { tr } from '@/lib/i18n'

type Issue = { line: number; name: string; message: string }
type Result = {
  dryRun: boolean
  rows: number
  added: number
  updated: number
  unchanged: number
  skipped: Issue[]
  warnings: Issue[]
  notes: Issue[]
  newDepartments: string[]
  updates: { line: number; name: string; changes: string[] }[]
}

const TEMPLATE_HEADER = 'Full Name,Work Email,Position,Department,Phone,Hire Date,Supervisor,HR Staff'
const TEMPLATE_ROWS = [
  'Rana Haddad,rana.haddad@inara.org,Communications Officer,Communications,+961 1 234 567,2026-01-15,Imad Bazzi,No',
  'Karim Nasser,karim.nasser@inara.org,Finance Officer,Support Services,,2026-02-01,karim.supervisor@inara.org,No',
]

// Import the employee directory from CSV — the same file the Export button
// produces (extra columns are ignored) or the template. Always checks the
// file first and shows what will happen before anything is saved.
export function DirectoryImportDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { toast } = useToast()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [csv, setCsv] = useState('')
  const [fileName, setFileName] = useState('')
  const [updateExisting, setUpdateExisting] = useState(true)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  function reset() {
    setCsv('')
    setFileName('')
    setResult(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function run(dryRun: boolean, text = csv, update = updateExisting) {
    if (!text.trim()) return
    setBusy(true)
    try {
      const res = await api<Result>('/api/employees/import', { method: 'POST', body: JSON.stringify({ csv: text, updateExisting: update, dryRun }) })
      setResult(res)
      if (!dryRun) {
        toast({ title: tr('Directory imported'), description: tr('{added} added · {updated} updated · {skipped} skipped', { added: res.added, updated: res.updated, skipped: res.skipped.length }) })
        onDone()
      }
    } catch (err) {
      toast({ title: dryRun ? tr('Could not read the file') : tr('Import failed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  function downloadTemplate() {
    const blob = new Blob(['﻿' + [TEMPLATE_HEADER, ...TEMPLATE_ROWS].join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'employee-import-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const done = result && !result.dryRun
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tr('Import employees from CSV')}</DialogTitle>
          <DialogDescription>
            {tr('Use the same file the')} <span className="font-medium">{tr('Export')}</span> {tr('button gives you, or the template. Columns: Full Name, Work Email, Position, Department, Phone, Hire Date, Supervisor (name or email), HR Staff (Yes/No). Other columns are ignored. The file is checked first — nothing is saved until you confirm.')}
          </DialogDescription>
        </DialogHeader>

        {!result && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv,.txt"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const text = await file.text()
                  setCsv(text)
                  setFileName(file.name)
                  await run(true, text)
                }}
              />
              <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
                {busy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <FileUp className="me-1.5 h-4 w-4" />} {tr('Choose a CSV file')}
              </Button>
              <Button variant="ghost" size="sm" onClick={downloadTemplate}>
                <Download className="me-1.5 h-3.5 w-3.5" /> {tr('Download template')}
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="import-paste">{tr('…or paste the CSV (with its heading row)')}</Label>
              <Textarea
                id="import-paste"
                rows={6}
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                className="font-mono text-xs"
                placeholder={TEMPLATE_HEADER + '\n' + TEMPLATE_ROWS[0]}
              />
            </div>
            <UpdateOption checked={updateExisting} onChange={setUpdateExisting} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                {tr('Cancel')}
              </Button>
              <Button onClick={() => run(true)} disabled={busy || !csv.trim()}>
                {busy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : null}
                {tr('Check file')}
              </Button>
            </div>
          </div>
        )}

        {result && (
          <div className="space-y-4 text-sm">
            {fileName && <p className="text-xs text-muted-foreground">{tr('File: {fileName} · {rows} rows', { fileName: fileName, rows: result.rows })}</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label={done ? tr('Added') : tr('Will be added')} value={result.added} tone="emerald" />
              <Stat label={done ? tr('Updated') : tr('Will be updated')} value={result.updated} tone="sky" />
              <Stat label={tr('Unchanged')} value={result.unchanged} tone="stone" />
              <Stat label={tr('Skipped')} value={result.skipped.length} tone={result.skipped.length ? 'red' : 'stone'} />
            </div>
            {result.newDepartments.length > 0 && (
              <p className="rounded-lg border bg-muted/40 p-3">
                <span className="font-medium">{tr('New departments:')} </span>
                {result.newDepartments.join(', ')}
              </p>
            )}
            <IssueList title={tr('Skipped — not imported')} icon={<XCircle className="h-4 w-4 text-red-600" />} items={result.skipped} cls="border-red-200 bg-red-50" />
            <IssueList title={tr('Check after import')} icon={<AlertTriangle className="h-4 w-4 text-amber-600" />} items={result.warnings} cls="border-amber-200 bg-amber-50" />
            <IssueList title={tr('For your information')} icon={<Info className="h-4 w-4 text-sky-600" />} items={result.notes} cls="border-sky-200 bg-sky-50" collapsed />
            {result.updates.length > 0 && (
              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer font-medium">
                  {done ? tr('Updated') : tr('Changes to existing employees')} ({result.updates.length})
                </summary>
                <ul className="mt-2 space-y-1">
                  {result.updates.map((u) => (
                    <li key={u.line + u.name}>
                      <span className="text-muted-foreground">{tr('Line {line} ·', { line: u.line })} </span>
                      <span className="font-medium">{u.name}</span>: {u.changes.join('; ')}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {done ? (
              <div className="flex items-center justify-between gap-2 border-t pt-4">
                <p className="flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" /> {tr('Import complete. New employees activate their account with “First time” on the sign-in page.')}
                </p>
                <Button onClick={() => onOpenChange(false)}>{tr('Close')}</Button>
              </div>
            ) : (
              <div className="space-y-3 border-t pt-4">
                <UpdateOption
                  checked={updateExisting}
                  onChange={(v) => {
                    setUpdateExisting(v)
                    run(true, csv, v)
                  }}
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" onClick={reset} disabled={busy}>
                    {tr('Choose another file')}
                  </Button>
                  <Button onClick={() => run(false)} disabled={busy || result.added + result.updated === 0}>
                    {busy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : null}
                    {tr('Import {added} new', { added: result.added })}{result.updated ? tr(' and update {updated}', { updated: result.updated }) : ''}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function UpdateOption({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <span>
        {tr('Update employees who are already in the directory')}
        <span className="block text-xs text-muted-foreground">
          {tr('Position, department, phone, hire date, supervisor and HR access are taken from the file. Empty cells never erase anything.')}
        </span>
      </span>
    </label>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone: 'emerald' | 'sky' | 'stone' | 'red' }) {
  const cls = { emerald: 'text-emerald-700', sky: 'text-sky-700', stone: 'text-stone-600', red: 'text-red-700' }[tone]
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-bold ${cls}`}>{value}</p>
    </div>
  )
}

function IssueList({ title, icon, items, cls, collapsed }: { title: string; icon: React.ReactNode; items: Issue[]; cls: string; collapsed?: boolean }) {
  if (items.length === 0) return null
  return (
    <details className={`rounded-lg border p-3 ${cls}`} open={!collapsed}>
      <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
        {icon} {title} ({items.length})
      </summary>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
        {items.map((i, k) => (
          <li key={k}>
            {i.line > 0 && <span className="text-muted-foreground">{tr('Line {line} ·', { line: i.line })} </span>}
            <span className="font-medium">{i.name}</span>: {i.message}
          </li>
        ))}
      </ul>
    </details>
  )
}
