import { mkdir, readdir, stat, unlink } from 'fs/promises'
import path from 'path'
import { db } from '@/lib/db'
import { getSetting, setSetting } from '@/lib/settings'

// SQLite backups with VACUUM INTO — a consistent copy taken while the app
// keeps running. Stored in BACKUP_DIR (default ./backups); the newest
// KEEP files are kept. Restore: stop the app and copy a backup over
// db/custom.db.
export const BACKUP_DIR = process.env.BACKUP_DIR ?? path.join(process.cwd(), 'backups')
const KEEP = Number(process.env.BACKUP_KEEP ?? 14)
const DAY = 24 * 60 * 60 * 1000

export async function createBackup(): Promise<{ file: string; size: number }> {
  await mkdir(BACKUP_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  const file = `inara-${stamp}.db`
  const full = path.join(BACKUP_DIR, file)
  // The path is generated here (no user input), so it is safe to inline.
  await db.$executeRawUnsafe(`VACUUM INTO '${full.replace(/'/g, "''")}'`)
  await setSetting('lastBackupAt', String(Date.now()))
  await prune()
  return { file, size: (await stat(full)).size }
}

export async function listBackups() {
  await mkdir(BACKUP_DIR, { recursive: true })
  const files = (await readdir(BACKUP_DIR)).filter((f) => /^inara-[\d-]+\.db$/.test(f)).sort().reverse()
  return Promise.all(
    files.map(async (f) => {
      const s = await stat(path.join(BACKUP_DIR, f))
      return { file: f, size: s.size, createdAt: s.mtime }
    })
  )
}

async function prune() {
  const files = await listBackups()
  for (const f of files.slice(KEEP)) await unlink(path.join(BACKUP_DIR, f.file)).catch(() => undefined)
}

// Daily automatic backup (checked whenever the app is in use).
export async function maybeAutoBackup() {
  const last = Number(await getSetting('lastBackupAt'))
  if (Number.isFinite(last) && Date.now() - last < DAY) return null
  return createBackup().catch(() => null)
}

export function isValidBackupName(name: string) {
  return /^inara-[\d-]+\.db$/.test(name)
}
