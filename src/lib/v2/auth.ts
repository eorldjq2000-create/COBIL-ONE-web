import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase';
import { clearSessionCookie } from './sessionCookie';

export type AuthProvider = Pick<SupabaseClient['auth'], 'getSession' | 'signInWithPassword' | 'signInWithOAuth' | 'signOut'>;

let override: AuthProvider | null = null;
const provider = (): AuthProvider => override ?? getSupabaseClient().auth;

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

export async function signOut(): Promise<void> {
  try {
    if (typeof window !== 'undefined') await clearSessionCookie(await getAccessToken());
  } finally {
    const { error } = await provider().signOut();
    if (error) throw error;
  }
}
