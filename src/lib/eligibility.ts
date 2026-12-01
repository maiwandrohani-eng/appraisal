import { getMinTenureDays } from '@/lib/settings'

const DAY = 24 * 60 * 60 * 1000

// Is this employee appraised in this cycle? Inactive employees never are;
// new hires must have joined at least `minTenureDays` before the cycle ends.
export async function eligibility(
  employee: { active: boolean; hireDate: Date | null },
  cycle: { endDate: Date; label: string }
): Promise<{ eligible: true } | { eligible: false; reason: string }> {
  if (!employee.active) return { eligible: false, reason: 'This employee is no longer active.' }
  if (!employee.hireDate) return { eligible: true }
  const minDays = await getMinTenureDays()
  const cutoff = new Date(cycle.endDate.getTime() - minDays * DAY)
  if (employee.hireDate > cutoff) {
    return {
      eligible: false,
      reason: `Joined after ${cutoff.toISOString().slice(0, 10)} — staff need ${minDays} days in the period to be appraised. Your first appraisal is next period.`,
    }
  }
  return { eligible: true }
}
