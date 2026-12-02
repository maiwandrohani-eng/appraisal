import { db } from '@/lib/db'

export const DEV_CATEGORIES = ['CAPACITY', 'SKILL', 'CAREER', 'TRAINING', 'FEEDBACK'] as const
export type DevCategory = (typeof DEV_CATEGORIES)[number]
export const DEV_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const

export type Resource = { label: string; url: string }

export function parseResources(raw: string | null | undefined): Resource[] {
  try {
    const parsed = JSON.parse(raw ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r.url === 'string') : []
  } catch {
    return []
  }
}

// Only http(s) links are kept (no javascript: or other schemes).
export function cleanResources(raw: unknown): Resource[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((r) => ({ label: String(r?.label ?? '').trim().slice(0, 120), url: String(r?.url ?? '').trim().slice(0, 500) }))
    .filter((r) => /^https?:\/\/\S+$/i.test(r.url))
    .map((r) => ({ label: r.label || r.url, url: r.url }))
    .slice(0, 10)
}

export function isSafeUrl(url: string) {
  return /^https?:\/\/\S+$/i.test(url)
}

// Who an item is for (active staff only).
export async function audienceEmployeeIds(item: { audience: string; department: string | null }, explicitIds: string[] = []) {
  if (item.audience === 'ALL') return (await db.employee.findMany({ where: { active: true }, select: { id: true } })).map((e) => e.id)
  if (item.audience === 'DEPARTMENT')
    return (await db.employee.findMany({ where: { active: true, department: item.department ?? '' }, select: { id: true } })).map((e) => e.id)
  return explicitIds
}

// Staff who join later still receive items published to everyone or to their
// department: create any missing assignments when they open the page.
export async function syncAssignmentsFor(employee: { id: string; department: string; active: boolean }) {
  if (!employee.active) return
  const items = await db.developmentItem.findMany({
    where: {
      status: 'ACTIVE',
      OR: [{ audience: 'ALL' }, { audience: 'DEPARTMENT', department: employee.department }],
      assignments: { none: { employeeId: employee.id } },
    },
    select: { id: true },
  })
  if (items.length)
    await db.developmentAssignment.createMany({
      data: items.map((i) => ({ itemId: i.id, employeeId: employee.id })),
      skipDuplicates: true,
    })
}
