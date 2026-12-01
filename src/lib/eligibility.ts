import { getMinTenureDays } from '@/lib/settings'

const DAY = 24 * 60 * 60 * 1000

// Is this employee appraised in this cycle? Inactive employees and people
// without a supervisor never are;
// new hires must have joined at least `minTenureDays` before the cycle ends.
export async function eligibility(
  employee: { active: boolean; hireDate: Date | null; supervisorId?: string | null },
  cycle: { endDate: Date; label: string }
): Promise<{ eligible: true } | { eligible: false; reason: string }> {
  if (!employee.active) return { eligible: false, reason: 'This employee is no longer active.' }
  // Without a supervisor there is nobody to review them: the top of the
  // organization (e.g. the Board Chair), or someone HR still has to assign.
  if (employee.supervisorId === null)
    return {
      eligible: false,
      reason: 'No supervisor is assigned, so there is nobody to review this appraisal. The top of the organization (e.g. the Board Chair) is not appraised; for anyone else, HR needs to set a supervisor.',
    }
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
