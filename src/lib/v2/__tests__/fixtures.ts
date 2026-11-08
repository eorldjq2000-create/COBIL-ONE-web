import { vi } from 'vitest';
import type { AuthProvider } from '../auth';

export function fakeAuth(token: string | null = 'fake-access-token') {
  const user = { id: crypto.randomUUID() };
  const methods = {
    getSession: vi.fn().mockResolvedValue({
      data: { session: token === null ? null : { access_token: token, user } }, error: null,
    }),
    refreshSession: vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: new Error('Refresh unavailable') }),
    signInWithPassword: vi.fn().mockResolvedValue({ data: { session: null, user: null }, error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: { provider: 'kakao', url: 'https://auth.example.test' }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  };
  return { methods, provider: methods as unknown as AuthProvider };
}

export function jsonResponse(data: unknown = { ok: true }, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'content-type': 'application/json' },
  });
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
