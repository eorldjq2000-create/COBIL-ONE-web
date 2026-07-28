import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// 인증 관련, 모바일 전용 경로는 리다이렉트 로직에서 제외
const AUTH_PATHS = ['/login', '/register', '/register-staff', '/auth', '/pending-approval', '/join-company', '/forgot-password', '/verify-email', '/apply'];

export default function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  
  // 정적 파일, API, Next.js 내부 경로, 이미 모바일 경로인 경우 패스
  if (
    url.pathname.startsWith('/_next') ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/mobile') ||
    url.pathname.includes('.') ||
    AUTH_PATHS.some(p => url.pathname.startsWith(p))
  ) {
    return NextResponse.next();
  }

  // 모바일 UA 감지
  const userAgent = request.headers.get('user-agent') || '';
  const isMobile = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(userAgent);

  if (isMobile) {
    const session = request.cookies.get('session_token')?.value;
    if (!session) {
      // 미인증 모바일 유저 → 로그인 페이지로 튕겨냄 (Zero-Trust)
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }
    // 인증된 모바일 유저라면 어떤 경로든 모바일 대시보드로 리다이렉트
    url.pathname = '/mobile/dashboard';
    const response = NextResponse.redirect(url);
    // 디바이스 식별별 분리 캐싱 (엣지 캐시 꼬임 방지)
    response.headers.set('Vary', 'User-Agent');
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
