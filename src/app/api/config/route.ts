import { NextResponse } from 'next/server'
import { DEMO_MODE } from '@/lib/seed'

export const dynamic = 'force-dynamic'

// GET /api/config — public, pre-login settings for the sign-in screen.
export async function GET() {
  return NextResponse.json({ demoMode: DEMO_MODE })
}
