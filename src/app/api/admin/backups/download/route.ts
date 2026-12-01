import { backupArchive } from '@/lib/backup'
import { audit } from '@/lib/audit'
import { isResponse, requireAdmin } from '@/lib/auth'

// GET /api/admin/backups/download — build a full backup now and download it
// directly (works on every host, including serverless ones without storage).
export async function GET(request: Request) {
  const session = await requireAdmin(request)
  if (isResponse(session)) return session
  const { file, data } = await backupArchive()
  await audit(session, 'BACKUP_DOWNLOADED', file, 'generated on demand')
  return new Response(new Uint8Array(data), {
    headers: { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${file}"` },
  })
}
