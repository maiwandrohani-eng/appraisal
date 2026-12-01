import { mkdir, readdir, stat, unlink, writeFile } from 'fs/promises'
import path from 'path'
import { gzipSync } from 'zlib'
import { db } from '@/lib/db'
import { getSetting, setSetting } from '@/lib/settings'

// Database backups as a compressed JSON export of every table — works with
// any database (Postgres/Supabase or SQLite). Stored in BACKUP_DIR (default
// ./backups); the newest BACKUP_KEEP files are kept. Restore with:
//   npx tsx scripts/restore-backup.ts backups/<file>.json.gz
export const BACKUP_DIR = process.env.BACKUP_DIR ?? path.join(process.cwd(), 'backups')
// Serverless hosts (Vercel) have no lasting disk: backups are then downloaded
// on demand instead of being stored, and the daily automatic backup is off.
export const PERSISTENT_STORAGE = !process.env.VERCEL && process.env.BACKUP_STORAGE !== 'none'
const KEEP = Number(process.env.BACKUP_KEEP ?? 14)
const DAY = 24 * 60 * 60 * 1000

// Tables in an order that satisfies foreign keys when restoring.
export const BACKUP_TABLES = [
  'employee',
  'user',
  'cycle',
  'setting',
  'goalPlan',
  'goalCheckIn',
  'appraisal',
  'review',
  'feedback',
  'feedbackMessage',
  'feedbackView',
  'notification',
  'emailOutbox',
  'auditLog',
  'passwordReset',
] as const

type Delegate = { findMany: () => Promise<unknown[]> }

export async function exportAll() {
  const tables: Record<string, unknown[]> = {}
  for (const t of BACKUP_TABLES) tables[t] = await (db[t] as unknown as Delegate).findMany()
  return { app: 'inara-appraisal', version: 1, createdAt: new Date().toISOString(), tables }
}

export async function createBackup(): Promise<{ file: string; size: number }> {
  if (!PERSISTENT_STORAGE) throw new Error('This host has no lasting storage — download a backup instead.')
  await mkdir(/* turbopackIgnore: true */ BACKUP_DIR, { recursive: true })
  const { file, data } = await backupArchive()
  await writeFile(path.join(/* turbopackIgnore: true */ BACKUP_DIR, file), data)
  await setSetting('lastBackupAt', String(Date.now()))
  await prune()
  return { file, size: data.length }
}

export async function backupArchive(): Promise<{ file: string; data: Buffer }> {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  return { file: `inara-${stamp}.json.gz`, data: gzipSync(Buffer.from(JSON.stringify(await exportAll()))) }
}

export async function listBackups() {
  if (!PERSISTENT_STORAGE) return []
  await mkdir(/* turbopackIgnore: true */ BACKUP_DIR, { recursive: true })
  const files = (await readdir(/* turbopackIgnore: true */ BACKUP_DIR)).filter(isValidBackupName).sort().reverse()
  return Promise.all(
    files.map(async (f) => {
      const s = await stat(path.join(/* turbopackIgnore: true */ BACKUP_DIR, f))
      return { file: f, size: s.size, createdAt: s.mtime }
    })
  )
}

async function prune() {
  const files = await listBackups()
  for (const f of files.slice(KEEP)) await unlink(path.join(/* turbopackIgnore: true */ BACKUP_DIR, f.file)).catch(() => undefined)
}

// Daily automatic backup (checked whenever the app is in use).
export async function maybeAutoBackup() {
  if (!PERSISTENT_STORAGE) return null
  const last = Number(await getSetting('lastBackupAt'))
  if (Number.isFinite(last) && Date.now() - last < DAY) return null
  return createBackup().catch(() => null)
}

export function isValidBackupName(name: string) {
  return /^inara-[\d-]+\.json\.gz$/.test(name)
}
