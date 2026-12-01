import { db } from '@/lib/db'

// Generic key/value organization settings.
export async function getSetting(key: string): Promise<string | null> {
  return (await db.setting.findUnique({ where: { key } }))?.value ?? null
}

export async function setSetting(key: string, value: string | null) {
  if (value == null) {
    await db.setting.deleteMany({ where: { key } })
    return
  }
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
}

const CEO_KEY = 'ceoEmployeeId'

// The employee the administrator designated as CEO (or null if not set).
export async function getCeo() {
  const id = await getSetting(CEO_KEY)
  if (!id) return null
  return db.employee.findUnique({ where: { id }, select: { id: true, fullName: true, position: true } })
}

export async function setCeo(employeeId: string | null) {
  await setSetting(CEO_KEY, employeeId)
}

// Employees hired fewer than this many days before a cycle ends are not
// appraised in that cycle (they start with the next one).
export const DEFAULT_MIN_TENURE_DAYS = 90
export async function getMinTenureDays(): Promise<number> {
  const stored = await getSetting('minTenureDays')
  if (stored == null || stored === '') return DEFAULT_MIN_TENURE_DAYS // Number(null) would be 0
  const raw = Number(stored)
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_MIN_TENURE_DAYS
}
