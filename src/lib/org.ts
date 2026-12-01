import { getSetting, setSetting } from '@/lib/settings'

// People HR marked as the top of the organization (e.g. the Board Chair):
// they have no supervisor and are not appraised in the app. Everyone else
// must have a supervisor. Stored as a setting, so no schema change is needed.
const KEY = 'topLevelEmployeeIds'

export async function getTopLevelIds(): Promise<Set<string>> {
  try {
    const parsed = JSON.parse((await getSetting(KEY)) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed.map(String) : [])
  } catch {
    return new Set()
  }
}

export async function isTopLevel(employeeId: string): Promise<boolean> {
  return (await getTopLevelIds()).has(employeeId)
}

export async function setTopLevel(employeeId: string, topLevel: boolean) {
  const ids = await getTopLevelIds()
  if (topLevel) ids.add(employeeId)
  else ids.delete(employeeId)
  await setSetting(KEY, JSON.stringify([...ids]))
}
