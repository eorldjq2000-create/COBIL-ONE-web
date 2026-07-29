import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const locales = ['ko', 'en', 'ja', 'zh']
const defaultLocale = 'ko'

// 인증 관련, 모바일 전용 경로는 리다이렉트 로직에서 제외
const AUTH_PATHS = ['/login', '/register', '/register-staff', '/auth', '/pending-approval', '/join-company', '/forgot-password', '/verify-email', '/apply'];

function getLocale(request: NextRequest): string {
  // Check cookie first
  const cookieLocale = request.cookies.get('NEXT_LOCALE')?.value
  if (cookieLocale && locales.includes(cookieLocale)) {
    return cookieLocale
  }

  // Very basic accept-language parse
  const acceptLang = request.headers.get('accept-language')
  if (acceptLang) {
    const preferred = acceptLang.split(',')[0].split('-')[0]
    if (locales.includes(preferred)) {
      return preferred
    }
  }

  return defaultLocale
}

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = request.nextUrl

  // Ignore /api, /_next, /static, public files, etc.
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/mobile') ||
    pathname.includes('.')
  ) {
    return NextResponse.next()
  }

  const isAuthPath = AUTH_PATHS.some(p => pathname.startsWith(p) || pathname.startsWith(`/${defaultLocale}${p}`));
  const isMobilePath = pathname.includes('/mobile');
  
  // 모바일 UA 감지 로직 (proxy.ts에서 통합)
  if (!isAuthPath && !isMobilePath) {
    const userAgent = request.headers.get('user-agent') || '';
    const isMobile = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(userAgent);

    if (isMobile) {
      const session = request.cookies.get('session_token')?.value;
      const locale = getLocale(request);
      
      if (!session) {
        url.pathname = `/${locale}/login`;
        return NextResponse.redirect(url);
      }
      url.pathname = `/${locale}/mobile/dashboard`;
      const response = NextResponse.redirect(url);
      response.headers.set('Vary', 'User-Agent');
      return response;
    }
  }

  const pathnameHasLocale = locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`
  )

  if (pathnameHasLocale) {
    return NextResponse.next()
  }

  const locale = getLocale(request)
  request.nextUrl.pathname = `/${locale}${pathname}`
  return NextResponse.redirect(request.nextUrl)
}

export const config = {
  matcher: [
    // Skip all internal paths (_next, api, static files)
    '/((?!_next|api|.*\\.).*)',
  ],
}
