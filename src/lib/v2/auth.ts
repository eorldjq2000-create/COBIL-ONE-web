import type { SupabaseClient } from '@supabase/supabase-js';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getSupabaseClient, readAuthAction } from './supabase';
import { accessSession, clearSessionCookie, sameSession, type AccessSession } from './sessionCookie';
import { V2Error } from './errors';

export type AuthProvider = Pick<SupabaseClient['auth'], 'getSession' | 'signInWithPassword' | 'signInWithOAuth' | 'signOut'> & {
  updateUser?: SupabaseClient['auth']['updateUser'];
};

let override: AuthProvider | null = null;
const provider = (): AuthProvider => override ?? getSupabaseClient().auth;
const refreshes = new WeakMap<AuthProvider, { token: string; work: Promise<AccessSession> }>();
const expirations = new WeakMap<AuthProvider, { token: string; work: Promise<void> }>();
const consumedActions = new Set<string>();

export function setAuthProviderForTest(authProvider: AuthProvider | null): () => void {
  const previous = override;
  override = authProvider;
  return () => { override = previous; };
}

export async function getAccessToken(): Promise<string | null> {
  const { data, error } = await provider().getSession();
  if (error) throw error;
  return data.session?.access_token ?? null;
}

export async function getAccessSession(): Promise<AccessSession | null> {
  const { data, error } = await provider().getSession();
  if (error) throw error;
  return accessSession(data.session);
}

export async function assertCurrentSession(expected: AccessSession): Promise<void> {
  if (!sameSession(expected, await getAccessSession())) throw new V2Error(409, 'SESSION_CHANGED');
}

export async function refreshAccessSession(expected: AccessSession): Promise<AccessSession> {
  const auth = provider();
  const current = await getAccessSession();
  if (!sameSession(expected, current)) throw new V2Error(409, 'SESSION_CHANGED');
  // 지연된 401보다 자동 갱신이 앞섰으면 가장 최근 토큰을 사용한다.
  if (current!.token !== expected.token) return current!;
  const existing = refreshes.get(auth);
  if (existing?.token === expected.token) return existing.work;
  const work = (async () => {
    const { data, error } = await (auth as SupabaseClient['auth']).refreshSession();
    const renewed = accessSession(data.session);
    // 다른 계정 로그인 뒤 완료된 갱신 결과로 원래 요청을 다시 보내지 않는다.
    const latest = await getAccessSession();
    if (latest && !sameSession(expected, latest)) throw new V2Error(409, 'SESSION_CHANGED');
    if (error || !renewed) throw new V2Error(401, 'UNAUTHENTICATED');
    if (!sameSession(expected, renewed)) throw new V2Error(409, 'SESSION_CHANGED');
    return renewed;
  })();
  refreshes.set(auth, { token: expected.token, work });
  return work;
}

export function expireAccessSession(expected: AccessSession, navigate: () => void): Promise<void> {
  const auth = provider();
  const existing = expirations.get(auth);
  if (existing?.token === expected.token) return existing.work;
  const work = (async () => {
    const current = await getAccessSession();
    if (current && !sameSession(expected, current)) throw new V2Error(409, 'SESSION_CHANGED');
    try { await signOut(); } catch { /* 원래 HTTP 오류를 보존한다. */ }
    navigate();
  })();
  expirations.set(auth, { token: expected.token, work });
  return work;
}

export async function signUp(email: string, password: string, lang: string): Promise<void> {
  const { error } = await getSupabaseClient().auth.signUp({ email, password,
    options: { emailRedirectTo: `${window.location.origin}/${lang}/auth/action?type=signup` } });
  if (isLocalInstallMode() && error && ['user_already_exists', 'email_exists'].includes(error.code ?? '')) {
    throw Object.assign(new Error(error.message || 'USER_ALREADY_EXISTS'), { code: 'user_already_exists' });
  }
  // 공급자의 중복 계정 응답으로 계정 존재를 드러내지 않는다.
  if (error && !['user_already_exists', 'email_exists'].includes(error.code ?? '')) throw new Error('AUTH_SIGNUP_FAILED');
}

export async function completeEmailAction(href: string) {
  const action = readAuthAction(href);
  const secret = action.code ?? action.tokenHash!;
  if (consumedActions.has(secret) || consumedActions.size >= 100) throw new Error('AUTH_ACTION_INVALID');
  consumedActions.add(secret);
  const auth = getSupabaseClient().auth;
  const { data, error } = action.code ? await auth.exchangeCodeForSession(action.code)
    : await auth.verifyOtp({ token_hash: action.tokenHash!, type: action.type === 'recovery' ? 'recovery' : 'email' });
  if (error || !data.session) throw new Error('AUTH_ACTION_INVALID');
  return { type: action.type, redirectTo: action.redirectTo };
}

export async function signInWithPassword(email: string, password: string) {
  const { data, error } = await provider().signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signInWithKakao(redirectTo?: string) {
  const { data, error } = await provider().signInWithOAuth({
    provider: 'kakao', options: redirectTo ? { redirectTo } : undefined,
  });
  if (error) throw error;
  return data;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const auth = provider();
  if (!auth.updateUser) throw new Error('UPDATE_USER_UNAVAILABLE');
  const { error } = await auth.updateUser({
    password: newPassword,
    current_password: currentPassword,
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  try {
    if (typeof window !== 'undefined') await clearSessionCookie(await getAccessToken());
  } finally {
    try { sessionStorage.removeItem('w4:onboarding'); } catch { /* 저장소 없이 로그아웃 */ }
    try {
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('w4:onboarding-key:')) sessionStorage.removeItem(key);
    } catch { /* 저장소 없이 로그아웃 */ }
    const { error } = await provider().signOut();
    if (error) throw error;
  }
}
