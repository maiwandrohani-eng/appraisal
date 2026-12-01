'use client'

import { FORM_SECTIONS, goalOptionLabel, sectionScore, type Goal, type Ratings } from '@/lib/constants'

// Printable appraisal report (Print → "Save as PDF" for the personnel file).
// Built as a standalone HTML document in a new window so it prints cleanly.
export type ReportInput = {
  employeeName: string
  position: string
  department: string
  supervisorName: string | null
  period: string
  finalScore: number | null
  overallRating: number | null
  selfRatings: Ratings
  perspectives: { label: string; ratings: Ratings | null }[]
  goals: Goal[]
  employeeSummary: string | null
  managerSummary: string | null
  signature: string | null
  managerSignature: string | null
  submittedAt: string | null
  completedAt: string | null
  developmentPlan?: { area: string; action: string; support: string; targetDate: string }[]
  discussionHeldAt?: string | null
  discussionNotes?: string | null
  employeeResponse?: string | null
  employeeFinalComment?: string | null
  employeeAcknowledgedAt?: string | null
  nextLevelApproverName?: string | null
  nextLevelApprovedAt?: string | null
  raise?: { proposed: number | null; approved: number | null; status: string | null; note: string | null } | null
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const RESPONSE: Record<string, string> = { AGREE: 'Agrees', PARTLY: 'Partly agrees', DISAGREE: 'Disagrees' }

export function printAppraisal(r: ReportInput) {
  const cols = [{ label: 'Self', ratings: r.selfRatings }, ...r.perspectives]
  const sectionRows = FORM_SECTIONS.map(
    (s) =>
      `<tr><td>${esc(s.title)}</td>${cols
        .map((c) => {
          const v = c.ratings ? sectionScore(c.ratings, s.key) : null
          return `<td class="n">${v != null ? v.toFixed(2) : '—'}</td>`
        })
        .join('')}</tr>`
  ).join('')
  const goals = r.goals
    .map(
      (g, i) =>
        `<tr><td>${i + 1}. ${esc(g.description)}<div class="muted">Measured by: ${esc(g.measurement)}</div></td><td>${esc(
          g.selfRating ? goalOptionLabel(g.selfRating).split('—')[0] : '—'
        )}</td><td>${esc(g.managerRating ? goalOptionLabel(g.managerRating).split('—')[0] : '—')}</td></tr>`
    )
    .join('')
  const dev = (r.developmentPlan ?? [])
    .map((d) => `<tr><td>${esc(d.area)}</td><td>${esc(d.action)}</td><td>${esc(d.support || '—')}</td><td>${esc(d.targetDate || '—')}</td></tr>`)
    .join('')

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Appraisal — ${esc(r.employeeName)} — ${esc(r.period)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font: 11pt/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1f1a24; margin: 0; }
  .stripe { height: 5px; background: linear-gradient(90deg,#ffd140 0 25%,#de1582 25% 50%,#54c8e7 50% 75%,#58c0a5 75%); margin-bottom: 14px; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  header img { width: 44px; height: 44px; }
  h1 { font-size: 16pt; margin: 0; } h2 { font-size: 12pt; margin: 18px 0 6px; border-bottom: 1px solid #e6dfe8; padding-bottom: 3px; }
  .muted { color: #6b6170; font-size: 9.5pt; }
  table { width: 100%; border-collapse: collapse; font-size: 10pt; }
  th, td { border: 1px solid #e6dfe8; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #f7f2f6; } td.n { text-align: center; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
  .box { border: 1px solid #e6dfe8; border-radius: 6px; padding: 8px 10px; margin-top: 6px; }
  .score { font-size: 20pt; font-weight: 700; }
  .conf { margin-top: 18px; font-size: 8.5pt; color: #6b6170; }
</style></head><body>
<div class="stripe"></div>
<header><img src="${location.origin}/inara-mark.png" alt=""><div><h1>360° Performance Appraisal</h1><div class="muted">INARA · ${esc(r.period)}</div></div></header>
<div class="grid">
  <div><b>Employee:</b> ${esc(r.employeeName)}</div><div><b>Position:</b> ${esc(r.position)}</div>
  <div><b>Department:</b> ${esc(r.department)}</div><div><b>Supervisor:</b> ${esc(r.supervisorName ?? '—')}</div>
</div>
<div class="box"><span class="muted">Weighted final score</span><div class="score">${r.finalScore != null ? r.finalScore.toFixed(2) : '—'} / 5</div>
${r.overallRating ? `<div>Overall rating: ${esc(goalOptionLabel(r.overallRating))}</div>` : ''}
${r.raise ? `<div>Salary raise: proposed ${esc(r.raise.proposed ?? '—')}% · decision ${esc(r.raise.status ?? 'pending')}${r.raise.approved != null ? ` · approved ${esc(r.raise.approved)}%` : ''}${r.raise.note ? ` — ${esc(r.raise.note)}` : ''}</div>` : ''}</div>
<h2>Competency sections</h2>
<table><tr><th>Section</th>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>${sectionRows}</table>
<h2>Goals and performance objectives</h2>
<table><tr><th>Goal</th><th>Self</th><th>Manager</th></tr>${goals || '<tr><td colspan="3">—</td></tr>'}</table>
${r.employeeSummary ? `<h2>Employee summary</h2><p>${esc(r.employeeSummary)}</p>` : ''}
${r.managerSummary ? `<h2>Manager summary</h2><p>${esc(r.managerSummary)}</p>` : ''}
${r.discussionHeldAt ? `<h2>Appraisal discussion — ${day(r.discussionHeldAt)}</h2><p>${esc(r.discussionNotes)}</p>` : ''}
${dev ? `<h2>Development plan</h2><table><tr><th>Area</th><th>Action</th><th>Support</th><th>By</th></tr>${dev}</table>` : ''}
${r.employeeAcknowledgedAt ? `<h2>Employee response</h2><p><b>${esc(RESPONSE[r.employeeResponse ?? ''] ?? '—')}</b>${r.employeeFinalComment ? ` — ${esc(r.employeeFinalComment)}` : ''}</p>` : ''}
<h2>Signatures</h2>
<table>
<tr><td>Employee</td><td>${esc(r.signature ?? '—')}</td><td>${day(r.submittedAt)}</td></tr>
<tr><td>Immediate supervisor</td><td>${esc(r.managerSignature ?? '—')}</td><td>${day(r.completedAt)}</td></tr>
<tr><td>Employee acknowledgement</td><td>${r.employeeAcknowledgedAt ? esc(r.employeeName) : '—'}</td><td>${day(r.employeeAcknowledgedAt)}</td></tr>
<tr><td>Next-level supervisor</td><td>${esc(r.nextLevelApproverName ?? '—')}</td><td>${day(r.nextLevelApprovedAt)}</td></tr>
</table>
<p class="conf">Confidential. The signature indicates that the content of this assessment has been reviewed with the employee but does not necessarily signify agreement with the content. Printed ${day(new Date().toISOString())}.</p>
<script>window.onload = () => { window.print() }</script>
</body></html>`

  const w = window.open('', '_blank')
  if (!w) return false
  w.document.open()
  w.document.write(html)
  w.document.close()
  return true
}
