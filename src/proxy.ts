import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export default function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  
  // Exclude static files, API routes, Next.js internals, and already mobile paths
  if (
    url.pathname.startsWith('/_next') ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/mobile') ||
    url.pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // Basic mobile device detection via User-Agent
  const userAgent = request.headers.get('user-agent') || '';
  const isMobile = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(userAgent);

  if (isMobile) {
    // Rewrite root path to /mobile/dashboard
    if (url.pathname === '/') {
      const session = request.cookies.get('session_token')?.value;
      if (!session) {
        // 인증되지 않은 유저는 로그인으로 튕겨냄 (Zero-Trust)
        url.pathname = '/login';
        return NextResponse.redirect(url);
      }
      url.pathname = '/mobile/dashboard';
      const response = NextResponse.rewrite(url);
      // 보안 및 엣지 캐시(Edge Cache) 꼬임 방지: 디바이스 식별별로 분리 캐싱
      response.headers.set('Vary', 'User-Agent');
      return response;
    }
    
    // For other paths, we can optionally rewrite them to their /mobile/ equivalents
    // But since Next.js app router doesn't allow easy wildcard rewrites for client components without losing the URL,
    // we might just let them access the desktop versions, or redirect them.
    // For now, if they access /mobile/* paths directly, ensure they are logged in:
    if (url.pathname.startsWith('/mobile')) {
      const session = request.cookies.get('session_token')?.value;
      if (!session) {
        url.pathname = '/login';
        return NextResponse.redirect(url);
      }
    }
    // if we plan to create mobile-specific views for everything.
    // For now, we rewrite specific known paths or just the dashboard.
    // To support the Bento grid and bottom tabs across all modules, we might route them all to /mobile/...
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
