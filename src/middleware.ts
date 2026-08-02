import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdminRoute = /^\/(?:ko|en)?\/?(warehouse|finance|hr|sales|scm|settings|production|dashboard|crm)(\/.*)?$/i.test(pathname);

  if (isAdminRoute) {
    const token =
      request.cookies.get('next-auth.session-token')?.value ||
      request.cookies.get('session')?.value ||
      request.headers.get('authorization');

    if (!token) {
      return new NextResponse('Not Found', {
        status: 404,
        headers: {
          'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/:lang(ko|en)?/(warehouse|finance|hr|sales|scm|settings|production|dashboard|crm)/:path*',
    '/(crm)/:path*',
  ],
};
