import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { employeeDTO } from '@/lib/serialize'

// ============================================================
// Authentication helpers — passwords, expiring HMAC session tokens in
// HttpOnly cookies, and role guards.
// ============================================================

// In production a real secret is required — the code is public, so the demo
// fallback would let anyone forge sessions. Generate one with:
//   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
// Checked when a token is signed or verified (not at import, so building the
// app does not need the secret).
function authSecret(): string {
  const secret = process.env.AUTH_SECRET
  if (secret && secret.length >= 32) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET must be set to a random value of at least 32 characters in production.')
  }
  return 'inara-360-demo-secret-key'
}

export type Role = 'EMPLOYEE' | 'HR' | 'ADMIN'

export type Session = {
  userId: string
  email: string
  role: Role
  employeeId: string | null
  employee: ReturnType<typeof employeeDTO> | null
}

export const SESSION_COOKIE = 'inara.session'
export const SESSION_TTL_SECONDS = 8 * 60 * 60

// ------------------------------------------------------------
// Passwords — scrypt with a per-user random salt.
// ------------------------------------------------------------
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = String(stored).split(':')
  if (!salt || !hash) return false
  const candidate = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

// Default password HR sets when creating/resetting an employee account.
// Override in production with DEFAULT_EMPLOYEE_PASSWORD (the demo value is public).
export const DEFAULT_EMPLOYEE_PASSWORD = process.env.DEFAULT_EMPLOYEE_PASSWORD || 'inara2024'

// ------------------------------------------------------------
// Tokens — payload.signature (HMAC-SHA256), valid for one workday.
// ------------------------------------------------------------
export function signToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now(), exp: now + SESSION_TTL_SECONDS })).toString('base64url')
  const sig = createHmac('sha256', authSecret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyToken(token: string): { userId: string; issuedAt: number } | null {
  const [payload, sig] = String(token ?? '').split('.')
  if (!payload || !sig) return null
  const expected = createHmac('sha256', authSecret()).update(payload).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { uid?: string; iat?: number; exp?: number }
    const now = Math.floor(Date.now() / 1000)
    if (!parsed.uid || !Number.isSafeInteger(parsed.iat) || !Number.isInteger(parsed.exp) || parsed.iat! > Date.now() + 60_000 || parsed.exp! <= now || parsed.exp! - Math.floor(parsed.iat! / 1000) > SESSION_TTL_SECONDS)
      return null
    return { userId: parsed.uid, issuedAt: parsed.iat! }
  } catch {
    return null
  }
}

// ------------------------------------------------------------
// Session helpers for route handlers.
// ------------------------------------------------------------
function sessionCookie(request: Request): string | null {
  const cookies = request.headers.get('cookie') ?? ''
  const entry = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))
  return entry ? entry.slice(SESSION_COOKIE.length + 1) : null
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
  return response
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return response
}

async function loadSession(userId: string, issuedAt?: number): Promise<Session | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { employee: { include: { supervisor: true } } },
  })
  if (!user) return null
  // Changing a password or account role invalidates every earlier session.
  if (issuedAt !== undefined && issuedAt < user.updatedAt.getTime()) return null
  // Staff who have left the organization can no longer sign in.
  if (user.employee && !user.employee.active) return null
  return {
    userId: user.id,
    email: user.email,
    role: (user.role as Role) ?? 'EMPLOYEE',
    employeeId: user.employeeId,
    employee: user.employee ? employeeDTO(user.employee) : null,
  }
}

// Loads a full session (user + linked employee) for a user id.
export async function sessionForUser(userId: string): Promise<Session | null> {
  return loadSession(userId)
}

// Returns the session for a valid token, or null.
export async function getSession(request: Request): Promise<Session | null> {
  const authHeader = request.headers.get('authorization') ?? ''
  const token = sessionCookie(request) ?? (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null)
  if (!token) return null
  const verified = verifyToken(token)
  if (!verified) return null
  return loadSession(verified.userId, verified.issuedAt)
}

function rateLimitKey(scope: string, identity: string, windowMs: number) {
  const keyHash = createHmac('sha256', authSecret()).update(`${scope}:${identity}`).digest('hex')
  const windowStart = Math.floor(Date.now() / windowMs)
  return { key: `${keyHash}:${windowStart}`, expiresAt: new Date((windowStart + 1) * windowMs) }
}

// Has this identity already used up its allowance in the current window?
// (Reads without counting — used to count only failed sign-ins.)
export async function rateLimitStatus(scope: string, identity: string, limit: number, windowMs: number) {
  const { key, expiresAt } = rateLimitKey(scope, identity, windowMs)
  const row = await db.authRateLimit.findUnique({ where: { key }, select: { hits: true } })
  return { allowed: (row?.hits ?? 0) < limit, retryAfterSeconds: Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)) }
}

export async function consumeRateLimit(scope: string, identity: string, limit: number, windowMs: number) {
  const { key, expiresAt } = rateLimitKey(scope, identity, windowMs)
  const row = await db.authRateLimit.upsert({
    where: { key },
    create: { key, hits: 1, expiresAt },
    update: { hits: { increment: 1 } },
    select: { hits: true },
  })
  if (Math.random() < 0.02) await db.authRateLimit.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - windowMs) } } })
  return { allowed: row.hits <= limit, retryAfterSeconds: Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)) }
}

export function unauthorized(message = 'Please sign in to continue.') {
  return NextResponse.json({ error: message }, { status: 401 })
}

export function forbidden(message = 'You do not have permission to do this.') {
  return NextResponse.json({ error: message }, { status: 403 })
}

// Any signed-in user.
export async function requireSession(request: Request): Promise<Session | Response> {
  const session = await getSession(request)
  if (!session) return unauthorized()
  return session
}

// HR or ADMIN — employee directory management.
export async function requireHRorAdmin(request: Request): Promise<Session | Response> {
  const session = await getSession(request)
  if (!session) return unauthorized()
  if (session.role !== 'HR' && session.role !== 'ADMIN') return forbidden('Only HR or an administrator can do this.')
  return session
}

// HR only — the dashboard and every final appraisal form.
export async function requireHR(request: Request): Promise<Session | Response> {
  const session = await getSession(request)
  if (!session) return unauthorized()
  if (session.role !== 'HR') return forbidden('The HR dashboard is restricted to HR staff.')
  return session
}

// ADMIN only — system settings.
export async function requireAdmin(request: Request): Promise<Session | Response> {
  const session = await getSession(request)
  if (!session) return unauthorized()
  if (session.role !== 'ADMIN') return forbidden('Only an administrator can use system settings.')
  return session
}

// Guards that need the signed-in employee (not admin/HR-as-admin).
export async function requireEmployee(request: Request): Promise<Session | Response> {
  const session = await getSession(request)
  if (!session) return unauthorized()
  if (!session.employeeId) return forbidden('This action requires an employee account.')
  return session
}

export function isResponse(value: unknown): value is Response {
  return value instanceof Response
}
