import { NextResponse } from 'next/server'
import { ensureSeeded } from '@/lib/seed'
import { clearSessionCookie, getSession } from '@/lib/auth'

// GET /api/auth/me — restore the session from the stored token.
// Returns { session: null } (not an error) when nobody is signed in,
// so the app can quietly show the sign-in screen.
export async function GET(request: Request) {
  await ensureSeeded()
  const session = await getSession(request)
  const response = NextResponse.json({ session })
  return session ? response : clearSessionCookie(response)
}
