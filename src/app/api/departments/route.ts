import { NextResponse } from 'next/server'
import { getDepartments } from '@/lib/departments'
import { isResponse, requireSession } from '@/lib/auth'

// GET /api/departments — the departments in use in the directory.
export async function GET(request: Request) {
  const session = await requireSession(request)
  if (isResponse(session)) return session
  return NextResponse.json({ departments: await getDepartments() })
}
