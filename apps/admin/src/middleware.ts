import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 허용되는 공개 경로 (로그인, 정적 리소스 등)
  const isPublicPath = 
    pathname.startsWith('/login') || 
    pathname.startsWith('/forgot-password') || 
    pathname.startsWith('/_next') || 
    pathname.startsWith('/favicon.ico') ||
    pathname.startsWith('/api') || // API 검증은 api-auth.ts 가 담당
    pathname.match(/\.(png|jpg|jpeg|gif|svg|webp|ico|json|js)$/);

  if (!isPublicPath) {
    // 향후 쿠키 기반 세션(session cookie) 도입 시 여기에 검증 로직 추가
    // const session = request.cookies.get('__session');
    // if (!session) return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
