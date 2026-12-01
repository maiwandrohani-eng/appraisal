import { NextResponse } from 'next/server'
import { BACKUP_DIR, PERSISTENT_STORAGE, createBackup, listBackups } from '@/lib/backup'
import { getSetting } from '@/lib/settings'
import { audit } from '@/lib/audit'
import { isResponse, requireAdmin } from '@/lib/auth'

// GET /api/admin/backups — list database backups (administrator only).
export async function GET(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const last = Number(await getSetting('lastBackupAt'))
  return NextResponse.json({ persistent: PERSISTENT_STORAGE, dir: BACKUP_DIR, lastBackupAt: Number.isFinite(last) && last > 0 ? new Date(last) : null, backups: await listBackups() })
}

// POST /api/admin/backups — take a backup now.
export async function POST(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  try {
    const backup = await createBackup()
    await audit(session, 'BACKUP_CREATED', backup.file)
    return NextResponse.json({ ok: true, ...backup })
  } catch (err) {
    return NextResponse.json({ error: `Backup failed: ${(err as Error).message}` }, { status: 500 })
  }
}
