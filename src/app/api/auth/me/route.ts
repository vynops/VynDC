import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { findUserById, isSuperAdmin } from '@/lib/user-store'

export async function GET() {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.json({
    id: session.id,
    email: session.email,
    name: session.name,
    role: session.role,
    superAdmin: isSuperAdmin(findUserById(session.id)),
  })
}
