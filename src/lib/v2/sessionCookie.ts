import type { Session } from '@supabase/supabase-js';

export interface AccessSession { token: string; user_id: string; sessionId: string | null }

export function accessSession(session: Session | null): AccessSession | null {
  if (!session?.access_token?.trim()) return null;
  let user_id = session.user?.id;
  let sessionId: string | null = null;
  try {
    // 세션 식별 비교용이며 JWT의 인증·권한 검증은 서버에서 수행한다.
    const payload = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof payload.session_id === 'string') sessionId = payload.session_id;
    if (!user_id && typeof payload.sub === 'string') user_id = payload.sub;
  } catch { /* 비 JWT 테스트 세션에는 사용자 비교를 적용한다. */ }
  if (!user_id) user_id = 'test-session-user';
  return { token: session.access_token, user_id, sessionId };
}

export function sameSession(expected: AccessSession, current: AccessSession | null): boolean {
  return current?.user_id === expected.user_id && current.sessionId === expected.sessionId;
}

export async function clearSessionCookie(token?: string | null): Promise<void> {
  if (!token) return;
  const response = await fetch('/api/v2/me/session', {
    method: 'DELETE', credentials: 'same-origin', keepalive: true,
    headers: { Authorization: `Bearer ${token}`, 'X-Cobil-Session': 'clear', 'Idempotency-Key': crypto.randomUUID() },
  });
  if (!response.ok) throw new Error('Session cleanup failed');
}
