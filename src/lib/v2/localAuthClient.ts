'use client';

import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

const STORAGE_KEY = 'cobil:local_session';
type AuthListener = (event: AuthChangeEvent, session: Session | null) => void;
const listeners = new Set<AuthListener>();

function readStoredSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.access_token || !parsed?.user?.id) return null;
    if (typeof parsed.expires_at === 'number' && parsed.expires_at * 1000 <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session: Session | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (session) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // sessionStorage unavailable
  }
}

function emit(event: AuthChangeEvent, session: Session | null): void {
  for (const listener of listeners) {
    try {
      listener(event, session);
    } catch {
      // keep notifying other listeners
    }
  }
}

async function callLocalAuth(payload: Record<string, unknown>, bearerToken?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  const res = await fetch('/api/v2/local-auth', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

let cachedLocalClient: { auth: Record<string, unknown> } | null = null;

/** Browser-side Supabase `.auth`-compatible adapter backed by `/api/v2/local-auth`. */
export function getLocalAuthClient() {
  if (cachedLocalClient) return cachedLocalClient;
  const auth = {
    async getSession() {
      return { data: { session: readStoredSession() }, error: null };
    },
    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners.delete(callback);
            },
          },
        },
      };
    },
    async signUp(params: { email: string; password: string }) {
      const { ok, status, json } = await callLocalAuth({
        action: 'signup',
        email: params.email,
        password: params.password,
      });
      if (!ok || !json.session) {
        const code = status === 409 ? 'user_already_exists' : 'local_signup_failed';
        return { data: { user: null, session: null }, error: Object.assign(new Error(json.message || code), { code }) };
      }
      const session = json.session as Session;
      writeStoredSession(session);
      emit('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },
    async signInWithPassword(params: { email: string; password: string }) {
      const { ok, json } = await callLocalAuth({
        action: 'login',
        email: params.email,
        password: params.password,
      });
      if (!ok || !json.session) {
        return { data: { user: null, session: null }, error: new Error(json.message || 'INVALID_CREDENTIALS') };
      }
      const session = json.session as Session;
      writeStoredSession(session);
      emit('SIGNED_IN', session);
      return { data: { user: session.user, session }, error: null };
    },
    async signInWithOAuth() {
      return { data: { provider: 'kakao', url: '' }, error: new Error('LOCAL_OAUTH_UNAVAILABLE') };
    },
    async refreshSession() {
      const session = readStoredSession();
      if (!session) return { data: { user: null, session: null }, error: new Error('NO_SESSION') };
      return { data: { user: session.user, session }, error: null };
    },
    async updateUser(attrs: { password?: string; current_password?: string }) {
      const current = readStoredSession();
      if (!current?.access_token) return { data: { user: null }, error: new Error('UNAUTHENTICATED') };
      const { ok, json } = await callLocalAuth(
        { action: 'update_password', current_password: attrs.current_password, password: attrs.password },
        current.access_token,
      );
      if (!ok) return { data: { user: null }, error: new Error(json.message || 'UPDATE_USER_FAILED') };
      return { data: { user: current.user }, error: null };
    },
    async signOut() {
      try {
        await callLocalAuth({ action: 'logout' });
      } finally {
        writeStoredSession(null);
        emit('SIGNED_OUT', null);
      }
      return { error: null };
    },
  };
  cachedLocalClient = { auth };
  return cachedLocalClient;
}

/** 온보딩 뒤 라이선스 티켓 쿠키를 받는다. 가입은 이미 끝났으므로 실패해도 false 만 돌려준다. */
export async function requestLocalLicenseLogin(consents: Array<{ type: string; version: string }>): Promise<boolean> {
  const token = readStoredSession()?.access_token;
  if (!token) return false;
  try {
    const { ok, json } = await callLocalAuth({ action: 'license_login', consents }, token);
    return ok && json.licensed === true;
  } catch {
    return false;
  }
}
