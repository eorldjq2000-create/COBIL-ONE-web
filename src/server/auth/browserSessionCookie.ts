import type { AuthUser } from './types';

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function attachBrowserSession(response: Response, request: Request, token: string, user: AuthUser): Response {
  const secure = new URL(request.url).protocol === 'https:' || process.env.NODE_ENV === 'production';
  const expiry = typeof user.payload.exp === 'number' ? user.payload.exp : 0;
  const maxAge = Math.max(0, Math.floor(expiry - Date.now() / 1000));
  response.headers.append('Set-Cookie', cookie('cobil_auth_token', token, maxAge, secure));
  return response;
}
export function clearBrowserSession(response: Response, request: Request): Response {
  const secure = new URL(request.url).protocol === 'https:' || process.env.NODE_ENV === 'production';
  for (const name of ['cobil_auth_token', 'session', 'session_token', 'next-auth.session-token']) {
    response.headers.append('Set-Cookie', cookie(name, '', 0, secure));
  }
  return response;
}
