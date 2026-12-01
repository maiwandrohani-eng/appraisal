import { db } from '@/lib/db'
import type { Session } from '@/lib/auth'

// Record a decision that affects people or pay. Never throws — auditing must
// not break the action itself.
export async function audit(session: Session | null, action: string, target?: string | null, details?: string | null) {
  try {
    await db.auditLog.create({
      data: {
        actorName: session ? (session.employee?.fullName ?? 'System Administrator') : 'System',
        actorRole: session?.role ?? 'SYSTEM',
        action,
        target: target ?? null,
        details: details ?? null,
      },
    })
  } catch {
    /* ignore */
  }
}
