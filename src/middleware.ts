import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { sendSecurityAlert } from '@/utils/alertWebhook';

const locales = ['ko', 'en', 'ja', 'zh'];
const defaultLocale = 'ko';
const AUTH_PATHS = ['/login', '/register', '/register-staff', '/auth', '/pending-approval', '/join-company', '/forgot-password', '/verify-email', '/apply'];

function getLocale(request: NextRequest): string {
  const cookieLocale = request.cookies.get('NEXT_LOCALE')?.value;
  if (cookieLocale && locales.includes(cookieLocale)) {
    return cookieLocale;
  }
  const acceptLang = request.headers.get('accept-language');
  if (acceptLang) {
    const preferred = acceptLang.split(',')[0].split('-')[0];
    if (locales.includes(preferred)) {
      return preferred;
    }
  }
  return defaultLocale;
}

export async function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = request.nextUrl;

  // 1. 내부 경로 및 정적 리소스 무시
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  let token = request.cookies.get('next-auth.session-token')?.value ||
              request.cookies.get('session')?.value ||
              request.cookies.get('session_token')?.value ||
              request.headers.get('authorization');

  const normalizedPath = pathname.length > 1 && pathname.endsWith('/') 
    ? pathname.slice(0, -1) 
    : pathname;

  // 2. /mobile 직하위 접근 시 /mobile/dashboard로 자동 리다이렉트 (404 방지)
  const isMobileRoot = normalizedPath === '/mobile' || locales.some(locale => normalizedPath === `/${locale}/mobile`);
  if (isMobileRoot) {
    const locale = getLocale(request);
    url.pathname = `/${locale}/mobile/dashboard`;
    return NextResponse.redirect(url);
  }

  const PUBLIC_PATHS = ['/'];
  const isMobilePath = normalizedPath.includes('/mobile');
  const isAuthPath = AUTH_PATHS.some(p => normalizedPath.startsWith(p) || locales.some(locale => normalizedPath.startsWith(`/${locale}${p}`)));
  const isLandingPage = normalizedPath === '/' || locales.some(locale => normalizedPath === `/${locale}`);
  const isPublicPath = isLandingPage || PUBLIC_PATHS.some(p => {
    return normalizedPath === p || 
           locales.some(locale => normalizedPath === `/${locale}${p}` || normalizedPath.startsWith(`/${locale}${p}/`));
  });

  // 3. 모바일 접속자 감지 및 전용 경로 리다이렉션 (Stealth 404보다 우선 처리)
  if (!isAuthPath && !isMobilePath && !isPublicPath) {
    const userAgent = request.headers.get('user-agent') || '';
    const isMobile = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(userAgent);

    if (isMobile) {
      const locale = getLocale(request);
      if (!token) {
        url.pathname = `/${locale}/login`;
        return NextResponse.redirect(url);
      }
      url.pathname = `/${locale}/mobile/dashboard`;
      const response = NextResponse.redirect(url);
      response.headers.set('Vary', 'User-Agent');
      return response;
    }
  }

  // 4. 어드민 경로 보안 체크 (Stealth 404)
  const isAdminRoute = /^\/(?:ko|en|ja|zh)?\/?(warehouse|finance|hr|sales|scm|settings|production|dashboard|crm)(\/.*)?$/i.test(pathname);

  if (isAdminRoute && !token) {
    const ip = request.headers.get('x-forwarded-for') || 'Unknown';
    sendSecurityAlert('무단 어드민 경로 접근 시도 차단 (Stealth 404 처리됨)', {
      reqUrl: request.url,
      ip,
      action: 'Unauthorized Access Attempt'
    }).catch(console.error);

    return new NextResponse('Not Found', {
      status: 404,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }

  // 4. 다국어(i18n) 라우팅 로직
  const pathnameHasLocale = locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`
  );

  if (pathnameHasLocale) {
    return NextResponse.next();
  }

  const locale = getLocale(request);
  request.nextUrl.pathname = `/${locale}${pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  matcher: [
    '/((?!_next|api|.*\\.).*)',
  ],
};
