'use client'

import { FORM_SECTIONS, goalOptionLabel, sectionScore, type Goal, type Ratings } from '@/lib/constants'
import { dateLocale, getCurrentLocale, tr } from '@/lib/i18n'
import { richToHtml } from '@/lib/rich-text'

// Formatted free text (sanitized HTML).
const rich = (v: string | null | undefined) => `<div class="rt">${richToHtml(v)}</div>`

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
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const RESPONSE: Record<string, string> = { AGREE: 'Agrees', PARTLY: 'Partly agrees', DISAGREE: 'Disagrees' }
const T = (s: string, v?: Record<string, string | number>) => esc(tr(s, v))

export function printAppraisal(r: ReportInput) {
  const cols = [{ label: tr('Self'), ratings: r.selfRatings }, ...r.perspectives]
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
        `<tr><td><b>${i + 1}.</b> ${rich(g.description)}<div class="muted"><b>${T('Measured by:')}</b> ${rich(g.measurement)}</div></td><td>${esc(
          g.selfRating ? goalOptionLabel(g.selfRating).split('—')[0] : '—'
        )}</td><td>${esc(g.managerRating ? goalOptionLabel(g.managerRating).split('—')[0] : '—')}</td></tr>`
    )
    .join('')
  const dev = (r.developmentPlan ?? [])
    .map((d) => `<tr><td>${esc(d.area)}</td><td>${esc(d.action)}</td><td>${esc(d.support || '—')}</td><td>${esc(d.targetDate || '—')}</td></tr>`)
    .join('')

  const rtl = getCurrentLocale() === 'ar'
  const html = `<!doctype html><html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${T('Appraisal')} — ${esc(r.employeeName)} — ${esc(r.period)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font: 11pt/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1f1a24; margin: 0; }
  .stripe { height: 5px; background: linear-gradient(90deg,#ffd140 0 25%,#de1582 25% 50%,#54c8e7 50% 75%,#58c0a5 75%); margin-bottom: 14px; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  header img { width: 44px; height: 44px; }
  h1 { font-size: 16pt; margin: 0; } h2 { font-size: 12pt; margin: 18px 0 6px; border-bottom: 1px solid #e6dfe8; padding-bottom: 3px; }
  .muted { color: #6b6170; font-size: 9.5pt; }
  .rt { display: block; } .rt p { margin: 0 0 3px; unicode-bidi: plaintext; } .rt ul, .rt ol { margin: 2px 0 4px; padding-inline-start: 18px; } .rt li { unicode-bidi: plaintext; } td .rt, .muted .rt { display: inline-block; vertical-align: top; width: 100%; }
  table { width: 100%; border-collapse: collapse; font-size: 10pt; }
  th, td { border: 1px solid #e6dfe8; padding: 5px 7px; text-align: start; vertical-align: top; }
  th { background: #f7f2f6; } td.n { text-align: center; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
  .box { border: 1px solid #e6dfe8; border-radius: 6px; padding: 8px 10px; margin-top: 6px; }
  .score { font-size: 20pt; font-weight: 700; }
  .conf { margin-top: 18px; font-size: 8.5pt; color: #6b6170; }
</style></head><body>
<div class="stripe"></div>
<header><img src="${location.origin}/inara-mark.png" alt=""><div><h1>${T('360° Performance Appraisal')}</h1><div class="muted">INARA · ${esc(r.period)}</div></div></header>
<div class="grid">
  <div><b>${T('Employee:')}</b> ${esc(r.employeeName)}</div><div><b>${T('Position:')}</b> ${esc(r.position)}</div>
  <div><b>${T('Department:')}</b> ${esc(r.department)}</div><div><b>${T('Supervisor:')}</b> ${esc(r.supervisorName ?? '—')}</div>
</div>
<div class="box"><span class="muted">${T('Weighted final score')}</span><div class="score">${r.finalScore != null ? r.finalScore.toFixed(2) : '—'} / 5</div>
${r.overallRating ? `<div>${T('Overall rating:')} ${esc(goalOptionLabel(r.overallRating))}</div>` : ''}
${r.raise ? `<div>${T('Salary raise: proposed {proposed}% · decision {status}', { proposed: r.raise.proposed ?? '—', status: tr(r.raise.status ?? 'pending') })}${r.raise.approved != null ? ` · ${T('approved {approved}%', { approved: r.raise.approved })}` : ''}${r.raise.note ? ` — ${esc(r.raise.note)}` : ''}</div>` : ''}</div>
<h2>${T('Competency sections')}</h2>
<table><tr><th>${T('Section')}</th>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>${sectionRows}</table>
<h2>${T('Goals and performance objectives')}</h2>
<table><tr><th>${T('Goal')}</th><th>${T('Self')}</th><th>${T('Manager')}</th></tr>${goals || '<tr><td colspan="3">—</td></tr>'}</table>
${r.employeeSummary ? `<h2>${T('Employee summary')}</h2>${rich(r.employeeSummary)}` : ''}
${r.managerSummary ? `<h2>${T('Manager summary')}</h2>${rich(r.managerSummary)}` : ''}
${r.discussionHeldAt ? `<h2>${T('Appraisal discussion')} — ${day(r.discussionHeldAt)}</h2>${rich(r.discussionNotes)}` : ''}
${dev ? `<h2>${T('Development plan')}</h2><table><tr><th>${T('Area')}</th><th>${T('Action')}</th><th>${T('Support')}</th><th>${T('By')}</th></tr>${dev}</table>` : ''}
${r.employeeAcknowledgedAt ? `<h2>${T('Employee response')}</h2><p><b>${esc(tr(RESPONSE[r.employeeResponse ?? ''] ?? '—'))}</b></p>${r.employeeFinalComment ? rich(r.employeeFinalComment) : ''}` : ''}
<h2>${T('Signatures')}</h2>
<table>
<tr><td>${T('Employee')}</td><td>${esc(r.signature ?? '—')}</td><td>${day(r.submittedAt)}</td></tr>
<tr><td>${T('Immediate supervisor')}</td><td>${esc(r.managerSignature ?? '—')}</td><td>${day(r.completedAt)}</td></tr>
<tr><td>${T('Employee acknowledgement')}</td><td>${r.employeeAcknowledgedAt ? esc(r.employeeName) : '—'}</td><td>${day(r.employeeAcknowledgedAt)}</td></tr>
<tr><td>${T('Next-level supervisor')}</td><td>${esc(r.nextLevelApproverName ?? '—')}</td><td>${day(r.nextLevelApprovedAt)}</td></tr>
</table>
<p class="conf">${T('Confidential. The signature indicates that the content of this assessment has been reviewed with the employee but does not necessarily signify agreement with the content. Printed {date}.', { date: day(new Date().toISOString()) })}</p>
<script>window.onload = () => { window.print() }</script>
</body></html>`

  const w = window.open('', '_blank')
  if (!w) return false
  w.document.open()
  w.document.write(html)
  w.document.close()
  return true
}
