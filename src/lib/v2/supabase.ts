import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getLocalAuthClient } from '@/lib/v2/localAuthClient';

let client: SupabaseClient | undefined;

export function getSupabaseClient(): SupabaseClient {
  if (typeof window === 'undefined') throw new Error('Supabase browser client requires a browser');
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (isLocalInstallMode() && !url?.trim()) {
    return getLocalAuthClient() as unknown as SupabaseClient;
  }
  if (!url?.trim()) throw new Error('NEXT_PUBLIC_SUPABASE_URL is required');
  if (!anonKey?.trim()) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is required');
  const endpoint = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash ||
    !(endpoint.protocol === 'https:' && endpoint.hostname.endsWith('.supabase.co') || local && endpoint.protocol === 'http:')) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not allowed');
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(anonKey)) {
    try {
      const claim = JSON.parse(atob(anonKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (claim.role !== 'anon') throw new Error('PRIVATE_AUTH_KEY');
    } catch { throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not public'); }
  }
  client = createClient(endpoint.origin, anonKey, { auth: {
    flowType: 'pkce', detectSessionInUrl: false,
    // 탭 세션만 유지하며 토큰이나 개인정보 프로필을 localStorage에 저장하지 않는다.
    storage: window.sessionStorage,
  } });
  return client;
}

export function safeAuthReturn(value: string | null, fallback: string): string {
  if (value === null) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || /[\\%\s\u0000-\u001f]/.test(value)) throw new Error('AUTH_REDIRECT_INVALID');
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin || !/^\/(ko|en|ja|zh)(?:\/[A-Za-z0-9_/-]*)?$/.test(url.pathname) ||
    /\/(auth\/action|mfa-recovery)(?:\/|$)/.test(url.pathname) || url.hash) throw new Error('AUTH_REDIRECT_INVALID');
  return url.pathname + url.search;
}

export function readAuthAction(href: string) {
  const url = new URL(href, window.location.origin);
  // 오류·중복 쿼리를 포함한 민감 값도 SDK 호출 전에 주소창에서 지운다.
  window.history.replaceState(null, '', window.location.pathname);
  if (url.origin !== window.location.origin || url.hash) throw new Error('AUTH_ACTION_INVALID');
  const params = url.searchParams;
  const allowed = new Set(['code', 'token_hash', 'type', 'redirectTo']);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) throw new Error('AUTH_ACTION_INVALID');
  }
  const callback = url.pathname === '/auth/callback';
  const type = params.get('type') ?? (callback ? 'oauth' : '');
  if (!['signup', 'recovery', 'oauth'].includes(type) || type === 'oauth' && !callback) throw new Error('AUTH_ACTION_INVALID');
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  if (Number(code !== null) + Number(tokenHash !== null) !== 1 ||
    code !== null && !/^[A-Za-z0-9_-]{1,2048}$/.test(code) ||
    tokenHash !== null && (!/^[A-Za-z0-9_-]{16,2048}$/.test(tokenHash) || callback)) throw new Error('AUTH_ACTION_INVALID');
  const lang = url.pathname.match(/^\/(ko|en|ja|zh)\//)?.[1] ?? 'ko';
  const redirectTo = safeAuthReturn(params.get('redirectTo'), `/${lang}/join-company`);
  return { code, tokenHash, type, redirectTo };
}
