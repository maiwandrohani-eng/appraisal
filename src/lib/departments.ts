import { db } from '@/lib/db'
import { DEPARTMENTS } from '@/lib/constants'

// Departments are whatever the organization uses: the list is built from the
// directory itself, so HR can add a new department simply by typing it for an
// employee (or importing it). The fixed list is only a starting point for an
// empty directory.

export const normalizeSpaces = (s: string) => s.replace(/[​-‏‪-‮⁦-⁩﻿]/g, '').replace(/\s+/g, ' ').trim()

export async function getDepartments(): Promise<string[]> {
  const rows = await db.employee.findMany({ select: { department: true }, distinct: ['department'] })
  const used = rows.map((r) => normalizeSpaces(r.department)).filter(Boolean)
  const list = used.length > 0 ? used : [...DEPARTMENTS]
  return [...new Set(list)].sort((a, b) => a.localeCompare(b))
}

// Damerau–Levenshtein distance (small strings only).
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  return d[a.length][b.length]
}

// Map a typed department onto an existing one when it is clearly the same
// (different case or spacing, or a small typo such as "Excutive Management").
export function canonicalDepartment(input: string, known: string[]): string {
  const value = normalizeSpaces(input)
  if (!value) return ''
  const lower = value.toLowerCase()
  const exact = known.find((k) => k.toLowerCase() === lower)
  if (exact) return exact
  if (value.length >= 6) {
    let best: { k: string; d: number } | null = null
    for (const k of known) {
      const dist = distance(lower, k.toLowerCase())
      if (dist <= 2 && (!best || dist < best.d)) best = { k, d: dist }
    }
    if (best) return best.k
  }
  return value
}

export function validDepartment(value: string): boolean {
  return value.length >= 2 && value.length <= 80
}
