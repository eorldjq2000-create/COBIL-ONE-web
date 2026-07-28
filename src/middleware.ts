import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const MOBILE_UA_REGEX = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i;

const SKIP_PATHS = ['/_next', '/api', '/mobile', '/login', '/register', '/register-staff', '/auth', '/pending-approval', '/join-company', '/forgot-password', '/verify-email', '/apply'];

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const shouldSkip = pathname.includes('.') || SKIP_PATHS.some(p => pathname.startsWith(p));
  if (shouldSkip) return NextResponse.next();

  const userAgent = request.headers.get('user-agent') || '';
  const isMobile = MOBILE_UA_REGEX.test(userAgent);

  if (isMobile) {
    const session = request.cookies.get('session_token')?.value;
    if (!session) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    const mobileUrl = request.nextUrl.clone();
    mobileUrl.pathname = '/mobile/dashboard';
    const response = NextResponse.redirect(mobileUrl);
    response.headers.set('Vary', 'User-Agent');
    return response;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
