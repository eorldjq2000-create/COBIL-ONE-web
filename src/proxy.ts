import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { sendSecurityAlert } from '@/utils/alertWebhook';
import { isPortalClaim } from '@/lib/portal/portalClaim';
import { classifyDriverPath, newNonce, buildDriverCsp } from '@/lib/http/driverCsp';
import { enforceLocalProxyGuard } from '@/server/local/lanGuard';
import { withLocalCsp } from '@/lib/http/localCsp';

const locales = ['ko', 'en', 'ja', 'zh'];
const defaultLocale = 'ko';
const AUTH_PATHS = ['/login', '/register', '/register-staff', '/auth', '/pending-approval', '/join-company', '/forgot-password', '/verify-email', '/apply'];
// 토큰 없이 열리는 화면(로케일 뒤 첫 경로 조각). 여기 없는 화면은 미로그인 시 로그인으로 보낸다 — 새 화면이 조용히 열리지 않게(PGR114)
const PUBLIC_SCREEN_SEGMENTS = ['login', 'register', 'register-staff', 'auth', 'pending-approval', 'join-company', 'forgot-password', 'verify-email', 'apply', 'mfa-recovery', 'privacy', 'terms', 'refund', 'portal', 'forbidden', 'unauthorized'];

// 서명 검증을 하지 않으므로 화면 경계도 보안 경계도 아니다 — 포털 계정을 포털로 안내하는 UX 방어일 뿐이다.
function decodeJwtPayloadUnsafe(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const json = typeof Buffer !== 'undefined'
      ? Buffer.from(b64, 'base64').toString('utf8')
      : atob(b64);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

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

async function routeRequest(request: NextRequest) {
  const localBlocked = enforceLocalProxyGuard(request);
  if (localBlocked) {
    return localBlocked;
  }

  const url = request.nextUrl.clone();
  const { pathname } = request.nextUrl;

  const driverKind = classifyDriverPath(pathname);
  if (driverKind === 'PASS') {
    return NextResponse.next();
  }
  if (driverKind === 'PAGE') {
    const nonce = newNonce();
    const csp = buildDriverCsp(nonce);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('Content-Security-Policy', csp);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set('Content-Security-Policy', csp);
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('X-Robots-Tag', 'noindex');
    return res;
  }

  // 1. 내부 경로 및 정적 리소스 무시
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const normalizedPath = pathname.length > 1 && pathname.endsWith('/') 
    ? pathname.slice(0, -1) 
    : pathname;

  const isPortalPath = normalizedPath === '/portal' ||
    normalizedPath.startsWith('/portal/') ||
    locales.some(locale => normalizedPath === `/${locale}/portal` || normalizedPath.startsWith(`/${locale}/portal/`));

  // 포털 쿠키가 내부 경로에 유입된 경우 쿠키 삭제 후 포털 로그인으로 307 리다이렉트 (화면 안내용 UX 방어)
  if (!isPortalPath) {
    const sessionCookie = request.cookies.get('session')?.value;
    const cobilCookie = request.cookies.get('cobil_auth_token')?.value;
    const sessionPayload = sessionCookie ? decodeJwtPayloadUnsafe(sessionCookie) : null;
    const cobilPayload = cobilCookie ? decodeJwtPayloadUnsafe(cobilCookie) : null;

    if (isPortalClaim(sessionPayload) || isPortalClaim(cobilPayload)) {
      const locale = getLocale(request);
      url.pathname = `/${locale}/portal/login`;
      const response = NextResponse.redirect(url, 307);
      response.cookies.delete('session');
      response.cookies.delete('cobil_auth_token');
      return response;
    }
  }

  let token = request.cookies.get('next-auth.session-token')?.value ||
              request.cookies.get('session')?.value ||
              request.cookies.get('session_token')?.value ||
              request.cookies.get('cobil_auth_token')?.value ||
              request.headers.get('authorization');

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

  // 3. 모바일 접속자 감지 및 전용 경로 리다이렉션
  if (!isAuthPath && !isMobilePath && !isPublicPath && !isPortalPath) {
    const userAgent = request.headers.get('user-agent') || '';
    const isMobile = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(userAgent);

    // 모바일 접속자가 루트(/) 또는 /dashboard 등에 접근할 경우 모바일 대시보드로 안내
    const isRootOrDashboard = normalizedPath === '/' || 
      locales.some(locale => normalizedPath === `/${locale}` || normalizedPath === `/${locale}/dashboard`);

    if (isMobile && isRootOrDashboard) {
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

  // 4. 화면 보호 — 공개 화면 허용목록 밖은 미인증 시 로그인으로(서명 검증은 API 가 한다, 여기는 화면 껍데기 차단)
  const localeStripped = normalizedPath.replace(/^\/(?:ko|en|ja|zh)(?=\/|$)/, '');
  const firstSegment = localeStripped.split('/')[1] ?? '';
  const isPublicScreen = firstSegment === '' || PUBLIC_SCREEN_SEGMENTS.includes(firstSegment);

  if (!isPublicScreen && !isPortalPath && !token) {
    const locale = getLocale(request);
    url.pathname = `/${locale}/login`;
    return NextResponse.redirect(url);
  }

  // 4. 다국어(i18n) 라우팅 로직
  if (normalizedPath === '/auth/callback' || normalizedPath.startsWith('/auth/callback/')) {
    return NextResponse.next();
  }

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

export async function proxy(request: NextRequest) {
  return withLocalCsp(await routeRequest(request));
}

export const config = {
  matcher: [
    '/((?!_next|.*\\.).*)',
    '/api/:path*',
  ],
};
