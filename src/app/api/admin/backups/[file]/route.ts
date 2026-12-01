import { readFile } from 'fs/promises'
import path from 'path'
import { NextResponse } from 'next/server'
import { BACKUP_DIR, isValidBackupName } from '@/lib/backup'
import { audit } from '@/lib/audit'
import { isResponse, requireAdmin } from '@/lib/auth'

// GET /api/admin/backups/[file] — download a backup (administrator only).
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const { file } = await params
  if (!isValidBackupName(file)) return NextResponse.json({ error: 'Invalid backup name.' }, { status: 400 })
  try {
    const data = await readFile(path.join(/* turbopackIgnore: true */ BACKUP_DIR, file))
    await audit(session, 'BACKUP_DOWNLOADED', file)
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${file}"` },
    })
  } catch {
    return NextResponse.json({ error: 'Backup not found.' }, { status: 404 })
  }
}
