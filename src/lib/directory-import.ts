// Employee-directory import: reads the same CSV the export produces (or the
// shorter template), works out what would change, and reports every problem
// by row — without writing anything. The API route applies the plan.
import { canonicalDepartment, normalizeSpaces, validDepartment } from '@/lib/departments'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type ExistingEmployee = {
  id: string
  fullName: string
  email: string
  position: string
  department: string
  phone: string | null
  hireDate: Date | null
  supervisorId: string | null
  isHR: boolean
  active: boolean
}

export type ImportRow = {
  line: number // line number in the file (header = 1)
  fullName: string
  email: string
  position: string
  department: string
  phone: string
  hireDate: string
  supervisor: string // name or email
  isHR?: boolean // undefined when the file has no HR column
}

export type Issue = { line: number; name: string; message: string }

export type PlannedCreate = {
  key: string // the new employee's email
  line: number
  fullName: string
  email: string
  position: string
  department: string
  phone: string | null
  hireDate: Date | null
  isHR: boolean
}

export type PlannedUpdate = {
  id: string
  line: number
  fullName: string
  data: Partial<Pick<ExistingEmployee, 'fullName' | 'position' | 'department' | 'phone' | 'hireDate' | 'isHR'>>
  changes: string[]
}

export type ImportPlan = {
  creates: PlannedCreate[]
  updates: PlannedUpdate[]
  // supervisor links to set: person (existing id or new email) → supervisor (existing id or new email)
  links: { person: string; supervisor: string; line: number }[]
  skipped: Issue[]
  warnings: Issue[]
  notes: Issue[]
  newDepartments: string[]
  unchanged: number
}

// ------------------------------------------------------------------ CSV
export function parseCsv(text: string): string[][] {
  // the delimiter is whichever of , ; or tab appears most in the header line
  const first = text.split('\n', 1)[0]
  const count = (c: string) => first.split(c).length - 1
  const delim = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]
  const rows: string[][] = []
  let cur: string[] = ['']
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur[cur.length - 1] += '"'
          i++
        } else inQuotes = false
      } else cur[cur.length - 1] += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === delim) cur.push('')
    else if (ch === '\n') {
      rows.push(cur)
      cur = ['']
    } else if (ch !== '\r') cur[cur.length - 1] += ch
  }
  rows.push(cur)
  return rows
}

// Map the header row onto fields. Accepts the export's columns (Employee
// Code, Account Status and appraisal columns are ignored) and the template's.
export function rowsFromCsv(text: string): { rows: ImportRow[]; error?: string } {
  const all = parseCsv(text.replace(/^﻿/, ''))
  const header = (all[0] ?? []).map((h) => normalizeSpaces(h).toLowerCase())
  const find = (test: (h: string) => boolean) => header.findIndex(test)
  const col = {
    name: find((h) => h === 'full name' || h === 'fullname' || h === 'name' || h === 'employee name'),
    email: find((h) => h.includes('email') && !h.includes('supervisor')),
    position: find((h) => h === 'position' || h === 'title' || h === 'job title'),
    department: find((h) => h.startsWith('department') || h === 'dept'),
    phone: find((h) => h.startsWith('phone') || h === 'mobile'),
    hire: find((h) => h.includes('hire')),
    supervisor: find((h) => h.includes('supervisor')),
    hr: find((h) => h === 'hr staff' || h === 'hr' || h === 'is hr' || h === 'hr access'),
  }
  if (col.name < 0 || col.email < 0)
    return { rows: [], error: 'The file needs at least a “Full Name” and a “Work Email” column (the same headings as the export).' }
  const cell = (r: string[], i: number) => (i >= 0 ? normalizeSpaces(r[i] ?? '') : '')
  const rows: ImportRow[] = []
  all.slice(1).forEach((r, i) => {
    if (!r.some((c) => c.trim() !== '')) return
    const hr = cell(r, col.hr).toLowerCase()
    rows.push({
      line: i + 2,
      fullName: cell(r, col.name),
      email: cell(r, col.email).toLowerCase(),
      position: cell(r, col.position),
      department: cell(r, col.department),
      phone: cell(r, col.phone),
      hireDate: cell(r, col.hire),
      supervisor: cell(r, col.supervisor),
      isHR: col.hr < 0 ? undefined : ['yes', 'y', 'true', '1', 'hr'].includes(hr),
    })
  })
  return { rows }
}

// 2026-01-15 · 15/01/2026 · 1/15/26 · 15.01.2026. When both numbers could be
// the month (e.g. 3/4/25) the US order month/day is used, as spreadsheet
// exports usually write it.
export function parseHireDate(s: string): { date: Date | null; ambiguous: boolean; invalid: boolean } {
  const v = s.trim()
  if (!v) return { date: null, ambiguous: false, invalid: false }
  let y: number, m: number, d: number, ambiguous = false
  let match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else if ((match = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    const a = Number(match[1]), b = Number(match[2])
    y = Number(match[3])
    if (y < 100) y += 2000
    if (a > 12) [d, m] = [a, b]
    else if (b > 12) [m, d] = [a, b]
    else {
      ;[m, d] = [a, b]
      ambiguous = a !== b
    }
  } else return { date: null, ambiguous: false, invalid: true }
  const date = new Date(Date.UTC(y, m - 1, d))
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() !== m - 1 || y < 1950 || y > 2100) return { date: null, ambiguous: false, invalid: true }
  return { date, ambiguous, invalid: false }
}

const nameKey = (s: string) => normalizeSpaces(s).toLowerCase().replace(/[’']/g, "'")

// ----------------------------------------------------------------- plan
export function planImport(
  rows: ImportRow[],
  existing: ExistingEmployee[],
  opts: { updateExisting: boolean; departments: string[]; topLevelIds: Set<string> }
): ImportPlan {
  const plan: ImportPlan = { creates: [], updates: [], links: [], skipped: [], warnings: [], notes: [], newDepartments: [], unchanged: 0 }
  const knownDepartments = [...opts.departments]
  const byEmail = new Map(existing.map((e) => [e.email.toLowerCase(), e]))
  const byName = new Map<string, ExistingEmployee[]>()
  for (const e of existing) byName.set(nameKey(e.fullName), [...(byName.get(nameKey(e.fullName)) ?? []), e])

  const seenEmails = new Map<string, ImportRow>()
  // every person in the final directory: key → name (key = existing id or new email)
  const people = new Map<string, string>(existing.map((e) => [e.id, e.fullName]))
  const rowPerson = new Map<ImportRow, string>()
  let ambiguousDates = 0

  for (const row of rows) {
    const label = row.fullName || row.email || '(empty row)'
    if (row.fullName.length < 2 || !EMAIL_RE.test(row.email)) {
      plan.skipped.push({ line: row.line, name: label, message: row.fullName.length < 2 ? 'Missing full name.' : `Missing or invalid email “${row.email}”.` })
      continue
    }
    const earlier = seenEmails.get(row.email)
    if (earlier) {
      plan.skipped.push({ line: row.line, name: label, message: `Email ${row.email} is already used by ${earlier.fullName} (line ${earlier.line}). Give this person their own email.` })
      continue
    }
    seenEmails.set(row.email, row)

    // department
    let department = ''
    if (row.department) {
      department = canonicalDepartment(row.department, knownDepartments)
      if (!validDepartment(department)) {
        plan.skipped.push({ line: row.line, name: label, message: `Department “${row.department}” is not valid.` })
        continue
      }
      if (!knownDepartments.includes(department)) {
        knownDepartments.push(department)
        plan.newDepartments.push(department)
      } else if (department !== normalizeSpaces(row.department)) {
        plan.notes.push({ line: row.line, name: label, message: `Department “${row.department}” read as “${department}”.` })
      }
    }
    const hire = parseHireDate(row.hireDate)
    if (hire.invalid) plan.warnings.push({ line: row.line, name: label, message: `Hire date “${row.hireDate}” not understood — left empty. Use YYYY-MM-DD.` })
    if (hire.ambiguous) ambiguousDates++

    // existing person? by email, else by exact name
    let match = byEmail.get(row.email)
    if (!match) {
      const sameName = byName.get(nameKey(row.fullName)) ?? []
      if (sameName.length === 1) {
        match = sameName[0]
        plan.notes.push({
          line: row.line,
          name: label,
          message: `Already in the directory as ${match.email} — matched by name; the email in the file (${row.email}) was not used.`,
        })
      }
    }

    if (match) {
      rowPerson.set(row, match.id)
      if (!opts.updateExisting) {
        plan.unchanged++
        continue
      }
      const data: PlannedUpdate['data'] = {}
      const changes: string[] = []
      if (byEmail.get(row.email) === match && row.fullName !== match.fullName) {
        data.fullName = row.fullName
        changes.push(`name → ${row.fullName}`)
      }
      if (row.position.length >= 2 && row.position !== match.position) {
        data.position = row.position
        changes.push(`position → ${row.position}`)
      }
      if (department && department !== match.department) {
        data.department = department
        changes.push(`department → ${department}`)
      }
      if (row.phone && row.phone !== (match.phone ?? '')) {
        data.phone = row.phone
        changes.push('phone')
      }
      if (hire.date && hire.date.toISOString().slice(0, 10) !== (match.hireDate?.toISOString().slice(0, 10) ?? '')) {
        data.hireDate = hire.date
        changes.push(`hire date → ${hire.date.toISOString().slice(0, 10)}`)
      }
      if (row.isHR !== undefined && row.isHR !== match.isHR) {
        data.isHR = row.isHR
        changes.push(`HR access → ${row.isHR ? 'yes' : 'no'}`)
      }
      if (changes.length) plan.updates.push({ id: match.id, line: row.line, fullName: match.fullName, data, changes })
      else plan.unchanged++
      continue
    }

    // new person
    if (row.position.length < 2 || !department) {
      plan.skipped.push({ line: row.line, name: label, message: !department ? 'Missing department.' : 'Missing position.' })
      continue
    }
    plan.creates.push({
      key: row.email,
      line: row.line,
      fullName: row.fullName,
      email: row.email,
      position: row.position,
      department,
      phone: row.phone || null,
      hireDate: hire.date,
      isHR: row.isHR ?? false,
    })
    people.set(row.email, row.fullName)
    rowPerson.set(row, row.email)
  }
  if (ambiguousDates > 0)
    plan.notes.push({ line: 0, name: 'Hire dates', message: `${ambiguousDates} date(s) like 3/4/25 were read as month/day/year. Use YYYY-MM-DD to be sure.` })

  // ---- supervisors (after everyone is known, so row order does not matter)
  const peopleByName = new Map<string, string[]>()
  for (const [key, name] of people) peopleByName.set(nameKey(name), [...(peopleByName.get(nameKey(name)) ?? []), key])
  const emailToKey = new Map<string, string>([...existing.map((e) => [e.email.toLowerCase(), e.id] as [string, string]), ...plan.creates.map((c) => [c.email, c.key] as [string, string])])

  const resolve = (ref: string): { key?: string; note?: string; problem?: string } => {
    if (ref.includes('@')) {
      const key = emailToKey.get(ref.toLowerCase())
      return key ? { key } : { problem: `Supervisor ${ref} is not in the directory or the file.` }
    }
    const k = nameKey(ref)
    const exact = peopleByName.get(k) ?? []
    if (exact.length === 1) return { key: exact[0] }
    if (exact.length > 1) return { problem: `More than one person is called “${ref}” — use the supervisor’s email instead.` }
    // a shortened name, e.g. “Heba Wataney” for “Heba Wataney Abdel Moaty”
    const starts = [...people].filter(([, name]) => nameKey(name).startsWith(k + ' '))
    if (starts.length === 1) return { key: starts[0][0], note: `Supervisor “${ref}” matched to ${starts[0][1]}.` }
    if (starts.length > 1) return { problem: `Supervisor “${ref}” matches several people (${starts.map(([, n]) => n).join(', ')}) — use the full name or email.` }
    return { problem: `Supervisor “${ref}” is not in the directory or the file.` }
  }

  const finalSupervisor = new Map<string, string | null>(existing.map((e) => [e.id, e.supervisorId]))
  for (const c of plan.creates) finalSupervisor.set(c.key, null)
  const noteOnce = new Set<string>()
  for (const row of rows) {
    const person = rowPerson.get(row)
    if (!person) continue
    const isExisting = !plan.creates.some((c) => c.key === person)
    if (isExisting && !opts.updateExisting) continue
    if (!row.supervisor) {
      if (!isExisting) plan.warnings.push({ line: row.line, name: row.fullName, message: 'No supervisor — assign one in the directory, or this person cannot be appraised.' })
      continue
    }
    if (isExisting && opts.topLevelIds.has(person)) {
      plan.warnings.push({ line: row.line, name: row.fullName, message: 'Marked as top of the organization — the supervisor in the file was not applied.' })
      continue
    }
    const r = resolve(row.supervisor)
    if (r.note && !noteOnce.has(r.note)) {
      noteOnce.add(r.note)
      plan.notes.push({ line: row.line, name: row.fullName, message: r.note })
    }
    if (!r.key) {
      plan.warnings.push({ line: row.line, name: row.fullName, message: `${r.problem} The supervisor was left empty.` })
      continue
    }
    if (r.key === person) {
      plan.warnings.push({ line: row.line, name: row.fullName, message: 'Listed as their own supervisor — left empty.' })
      continue
    }
    if (finalSupervisor.get(person) === r.key) continue
    finalSupervisor.set(person, r.key)
    plan.links.push({ person, supervisor: r.key, line: row.line })
  }

  // ---- no reporting loops (A → B → A)
  for (const link of [...plan.links]) {
    let cur: string | null | undefined = link.supervisor
    let loop = false
    for (let i = 0; i < 200 && cur; i++) {
      if (cur === link.person) {
        loop = true
        break
      }
      cur = finalSupervisor.get(cur)
    }
    if (loop) {
      finalSupervisor.set(link.person, existing.find((e) => e.id === link.person)?.supervisorId ?? null)
      plan.links = plan.links.filter((l) => l !== link)
      plan.warnings.push({ line: link.line, name: people.get(link.person) ?? '', message: 'This supervisor would create a reporting loop — not applied.' })
    }
  }
  // updates that only change the supervisor
  for (const link of plan.links) {
    if (plan.creates.some((c) => c.key === link.person)) continue
    const u = plan.updates.find((x) => x.id === link.person)
    const label = `supervisor → ${people.get(link.supervisor)}`
    if (u) u.changes.push(label)
    else {
      plan.updates.push({ id: link.person, line: link.line, fullName: people.get(link.person) ?? '', data: {}, changes: [label] })
      plan.unchanged = Math.max(0, plan.unchanged - 1)
    }
  }
  plan.updates.sort((a, b) => a.line - b.line)
  return plan
}
