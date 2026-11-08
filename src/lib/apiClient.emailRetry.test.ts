import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { apiFetch } from './apiClient';

describe('apiClient email verification retry', () => {
  const fetchMock = vi.fn();
  let resetAuth: () => void = () => {};

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    resetAuth = setAuthProviderForTest({
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    resetAuth();
    vi.unstubAllGlobals();
  });

  it('① 403 EMAIL_NOT_VERIFIED 시 Supabase 세션 토큰 주입 및 재시도 없이 403 응답 반환', async () => {
    setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'supabase-token-123' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await apiFetch('/api/orders');
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EMAIL_NOT_VERIFIED');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callHeaders = fetchMock.mock.calls[0][1].headers;
    expect(callHeaders['Authorization']).toBe('Bearer supabase-token-123');
  });

  it('② 세션 토큰이 없는 비로그인 상태에서 403 수신 시 1회만 fetch 하고 403 반환', async () => {
    setAuthProviderForTest({
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await apiFetch('/api/orders');
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EMAIL_NOT_VERIFIED');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callHeaders = fetchMock.mock.calls[0][1].headers;
    expect(callHeaders['Authorization']).toBeUndefined();
  });

  it('③ 403 응답 수신 시 무한 재시도 없이 1회 fetch 후 403 반환 (무한 루프 방지)', async () => {
    setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'supabase-token-123' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await apiFetch('/api/orders');
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EMAIL_NOT_VERIFIED');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
