import type { AuthUser } from './types';

export function isCookieSecure(request: Request): boolean {
  const protocol = new URL(request.url).protocol;
  if (process.env.COBIL_LOCAL_MODE === 'true' && protocol === 'http:') return false;
  return protocol === 'https:' || process.env.NODE_ENV === 'production';
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function attachBrowserSession(response: Response, request: Request, token: string, user: AuthUser): Response {
  const secure = isCookieSecure(request);
  const expiry = typeof user.payload.exp === 'number' ? user.payload.exp : 0;
  const maxAge = Math.max(0, Math.floor(expiry - Date.now() / 1000));
  response.headers.append('Set-Cookie', cookie('cobil_auth_token', token, maxAge, secure));
  return response;
}
export function clearBrowserSession(response: Response, request: Request): Response {
  const secure = isCookieSecure(request);
  for (const name of ['cobil_auth_token', 'session', 'session_token', 'next-auth.session-token', 'cobil_license_ticket']) {
    response.headers.append('Set-Cookie', cookie(name, '', 0, secure));
  }
  return response;
}
