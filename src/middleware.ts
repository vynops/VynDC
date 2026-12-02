import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'

const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/logout', '/api/auth/change-password']
// Authenticated by a per-update token held by the update worker, not by a session.
const TOKEN_PATHS = ['/api/settings/release/health']

function isPublic(pathname: string): boolean {
  return TOKEN_PATHS.includes(pathname) || PUBLIC_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'))
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isPublic(pathname)) return NextResponse.next()

  const token = request.cookies.get('vyndc_session')?.value
  if (!token) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    return NextResponse.redirect(loginUrl)
  }

  try {
    const secret = new TextEncoder().encode(
      process.env.VYNDC_SECRET ?? 'vyndc-fallback-dev-secret-change-in-prod'
    )
    const { payload } = await jwtVerify(token, secret)
    if (payload.mustChangePassword === true) {
      if (pathname === '/change-password') return NextResponse.next()
      if (pathname.startsWith('/api/')) {
        return NextResponse.json(
          { error: 'Change your password before continuing.', code: 'PASSWORD_CHANGE_REQUIRED' },
          { status: 403 }
        )
      }
      const changePasswordUrl = request.nextUrl.clone()
      changePasswordUrl.pathname = '/change-password'
      return NextResponse.redirect(changePasswordUrl)
    }
    return NextResponse.next()
  } catch {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    const response = NextResponse.redirect(loginUrl)
    response.cookies.delete('vyndc_session')
    return response
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
