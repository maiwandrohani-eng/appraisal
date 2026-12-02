// Restore a backup made by the app (Settings → Backups).
//   npx tsx scripts/restore-backup.ts backups/inara-YYYYMMDD-HHMMSS.json.gz
// WARNING: this replaces ALL data in the database DATABASE_URL points to.
// Stop the app first, and run it with --yes to confirm.
import { readFileSync } from 'fs'
import { gunzipSync } from 'zlib'
import { PrismaClient } from '@prisma/client'

const TABLES = [
  'employee', 'user', 'cycle', 'setting', 'goalPlan', 'goalCheckIn', 'appraisal', 'review',
  'feedback', 'feedbackMessage', 'feedbackView', 'notification', 'emailOutbox', 'auditLog', 'passwordReset',
  'developmentItem', 'developmentAssignment', 'authRateLimit',
] as const

type Delegate = {
  deleteMany: () => Promise<unknown>
  createMany: (args: { data: unknown[] }) => Promise<{ count: number }>
  update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>
}

async function main() {
  const [file, flag] = process.argv.slice(2)
  if (!file) throw new Error('Usage: npx tsx scripts/restore-backup.ts <backup.json.gz> --yes')
  const backup = JSON.parse(gunzipSync(readFileSync(file)).toString())
  if (backup.app !== 'inara-appraisal') throw new Error('Not an INARA appraisal backup.')
  console.log(`Backup from ${backup.createdAt}:`)
  for (const t of TABLES) console.log(`  ${t}: ${(backup.tables[t] ?? []).length}`)
  if (flag !== '--yes') {
    console.log('\nNothing changed. Re-run with --yes to replace ALL current data with this backup.')
    return
  }

  const db = new PrismaClient()
  // Everything runs in one transaction: a failed restore changes nothing.
  await db.$transaction(async (tx) => {
    const d = (t: string) => (tx as unknown as Record<string, Delegate>)[t]
    for (const t of [...TABLES].reverse()) await d(t).deleteMany()
    for (const t of TABLES) {
      let rows = (backup.tables[t] ?? []) as Record<string, unknown>[]
      // Employees reference each other (supervisor): insert first, link after.
      if (t === 'employee') rows = rows.map((r) => ({ ...r, supervisorId: null }))
      if (rows.length) await d(t).createMany({ data: rows })
    }
    for (const e of (backup.tables.employee ?? []) as { id: string; supervisorId: string | null }[]) {
      if (e.supervisorId) await d('employee').update({ where: { id: e.id }, data: { supervisorId: e.supervisorId } })
    }
  }, { timeout: 120_000 })
  await db.$disconnect()
  console.log('\nRestore complete.')
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
