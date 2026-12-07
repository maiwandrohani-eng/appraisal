// Interface translation. English text is the key: tr('Export CSV') shows the
// Arabic from src/messages/ar-ui.json when Arabic is selected and falls back to
// the English text when a translation is missing. Placeholders use {name}:
//   tr('Showing {shown} of {total}', { shown: 3, total: 7 })
// The current language is set by the I18nProvider before the app renders, so
// tr() works anywhere in client code (components, helpers, callbacks).

import ar from '@/messages/ar-ui.json'

export type Locale = 'en' | 'ar'
type Vars = Record<string, string | number | null | undefined>

const AR = ar as Record<string, string>
let current: Locale = 'en'

export function setCurrentLocale(locale: Locale) {
  current = locale
}

export function getCurrentLocale(): Locale {
  return current
}

function fill(text: string, vars?: Vars): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m))
}

export function tr(text: string, vars?: Vars): string {
  if (current === 'ar') {
    const hit = AR[text]
    if (hit) return fill(hit, vars)
  }
  return fill(text, vars)
}

// Messages that come from the server (errors, notifications) are English
// sentences, sometimes with names or numbers in them. Match them exactly, or
// against translated patterns such as "{name} submitted their self-assessment".
let patterns: { re: RegExp; names: string[]; ar: string }[] | null = null
function compiled() {
  if (patterns) return patterns
  patterns = []
  for (const [en, arText] of Object.entries(AR)) {
    if (!/\{\w+\}/.test(en)) continue
    const names: string[] = []
    const src = en
      .split(/(\{\w+\})/)
      .map((part) => {
        const m = part.match(/^\{(\w+)\}$/)
        if (m) {
          names.push(m[1])
          return '([\\s\\S]+?)'
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      })
      .join('')
    patterns.push({ re: new RegExp(`^${src}$`), names, ar: arText })
  }
  // longer (more specific) patterns first
  patterns.sort((a, b) => b.re.source.length - a.re.source.length)
  return patterns
}

export function trMessage(text: string | null | undefined): string {
  if (!text) return text ?? ''
  if (current !== 'ar') return text
  const exact = AR[text]
  if (exact) return exact
  for (const p of compiled()) {
    const m = text.match(p.re)
    if (m) {
      const vars: Vars = {}
      p.names.forEach((n, i) => (vars[n] = trPeriod(trMessage(m[i + 1]))))
      return fill(p.ar, vars)
    }
  }
  // multi-sentence messages: translate sentence by sentence when every part is known
  const parts = text.split(/(?<=[.!?])\s+/)
  if (parts.length > 1) {
    const out = parts.map((s) => AR[s] ?? null)
    if (out.every(Boolean)) return out.join(' ')
  }
  return text
}

// Date and number formatting in the current language (Western digits).
export function dateLocale(): string {
  return current === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB' // Levantine month names, Latin digits
}

// Fixed label tables defined at module level: each string value is read in the
// current language (getters), so existing code like LABELS[key] or
// option.label keeps working and shows Arabic when it is selected.
export function localizedRecord<T extends Record<string, string>>(table: T): T {
  const out = {} as T
  for (const [k, v] of Object.entries(table)) Object.defineProperty(out, k, { get: () => tr(v), enumerable: true })
  return out
}

export function localizedList<T extends object>(list: T[], keys: (keyof T)[]): T[] {
  return list.map((item) => {
    const out = { ...item }
    for (const k of keys) {
      const v = item[k]
      if (typeof v === 'string') Object.defineProperty(out, k, { get: () => tr(v), enumerable: true })
    }
    return out
  })
}

export function localizedMap<K extends string, T extends object>(map: Record<K, T>, keys: (keyof T)[]): Record<K, T> {
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, localizedList([v as T], keys)[0]])) as Record<K, T>
}

// Period labels from the server, e.g. "H2 2026 · 1 Jul – 31 Dec 2026": show
// the month names in the current language.
const AR_MONTHS: Record<string, string> = {
  Jan: 'كانون الثاني', Feb: 'شباط', Mar: 'آذار', Apr: 'نيسان', May: 'أيار', Jun: 'حزيران',
  Jul: 'تموز', Aug: 'آب', Sep: 'أيلول', Oct: 'تشرين الأول', Nov: 'تشرين الثاني', Dec: 'كانون الأول',
}
export function trPeriod(label: string | null | undefined): string {
  if (!label) return label ?? ''
  if (current !== 'ar') return label
  return label
    .replace(/\bH([12]) (\d{4})\b/g, (_, h, y) => `${h === '1' ? 'النصف الأول' : 'النصف الثاني'} ${y}`)
    .replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (_, d, m) => `${d} ${AR_MONTHS[m]}`)
}
