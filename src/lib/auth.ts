import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { employeeDTO } from '@/lib/serialize'

// ============================================================
// Authentication helpers — passwords, signed session tokens and
// role guards. Prototype-grade: HMAC-signed stateless tokens sent
// as `Authorization: Bearer <token>`; swap for NextAuth/httpOnly
// cookies + a real secret before production use.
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
// Tokens — payload.userId.signature (HMAC-SHA256).
// ------------------------------------------------------------
export function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url')
  const sig = createHmac('sha256', authSecret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyToken(token: string): string | null {
  const [payload, sig] = String(token ?? '').split('.')
  if (!payload || !sig) return null
  const expected = createHmac('sha256', authSecret()).update(payload).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { uid?: string }
    return parsed.uid ?? null
  } catch {
    return null
  }
}

// ------------------------------------------------------------
// Session helpers for route handlers.
// ------------------------------------------------------------
function bearer(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null
}

async function loadSession(userId: string): Promise<Session | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { employee: { include: { supervisor: true } } },
  })
  if (!user) return null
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
  const token = bearer(request)
  if (!token) return null
  const userId = verifyToken(token)
  if (!userId) return null
  return loadSession(userId)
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
