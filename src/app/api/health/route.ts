import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/health — deployment check. Reports which required settings are
// present (never their values) and whether the database answers. No data or
// secrets are returned.
export async function GET() {
  const required = ['DATABASE_URL', 'DIRECT_URL', 'AUTH_SECRET'] as const
  const env = Object.fromEntries(required.map((k) => [k, !!process.env[k]]))
  const authSecretOk = (process.env.AUTH_SECRET ?? '').length >= 32
  let database: string
  let adminAccountExists: boolean | null = null
  const missingTables: string[] = []
  try {
    await db.$queryRaw`SELECT 1`
    const tables = await Promise.all([db.employee.count(), db.authRateLimit.count()]).then(() => 'ok').catch(() => 'tables missing')
    database = tables
    adminAccountExists = (await db.user.count({ where: { role: 'ADMIN' } })) > 0
    // Tables added by later SQL scripts (004, 005) — reports any not yet created.
    const checks: [string, () => Promise<unknown>][] = [
      ['AuthRateLimit', () => db.authRateLimit.count()],
      ['DevelopmentItem', () => db.developmentItem.count()],
      ['DevelopmentAssignment', () => db.developmentAssignment.count()],
    ]
    for (const [name, run] of checks) if (!(await run().then(() => true).catch(() => false))) missingTables.push(name)
    if (missingTables.length) database = 'tables missing'
  } catch (err) {
    const e = err as { code?: string; errorCode?: string; name?: string; message?: string }
    // Only the error type/code — messages can contain connection details.
    database = `error: ${e.errorCode ?? e.code ?? e.name ?? 'unknown'}`
  }
  const ok = Object.values(env).every(Boolean) && authSecretOk && database === 'ok'
  return NextResponse.json(
    {
      ok,
      env,
      authSecretLongEnough: authSecretOk,
      database,
      demoMode: process.env.SEED_DEMO_DATA === 'true',
      // Production setup (presence only): first admin and the HR reset password
      adminConfigured: !!process.env.ADMIN_EMAIL && (process.env.ADMIN_PASSWORD ?? '').length >= 10,
      adminAccountExists,
      missingTables,
    },
    { status: ok ? 200 : 503 }
  )
}
