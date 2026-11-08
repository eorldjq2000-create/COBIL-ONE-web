import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { apiFetch, _resetMfaRedirectingForTest } from './apiClient';

describe('apiClient MFA_ENROLL_REQUIRED interceptor', () => {
  let dispatchMock: ReturnType<typeof vi.fn>;
  let resetAuth: () => void = () => {};

  beforeEach(() => {
    _resetMfaRedirectingForTest();
    dispatchMock = vi.fn();
    vi.stubGlobal('window', { dispatchEvent: dispatchMock, location: { origin: 'https://app.example.test' } });
    resetAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'dummy-supabase-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    resetAuth();
    vi.unstubAllGlobals();
  });

  it('1. 403 + MFA_ENROLL_REQUIRED → cobil:mfa-enroll-required 이벤트 1회, status 403 그대로', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'MFA_ENROLL_REQUIRED' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiFetch('/api/protected');
    expect(res.status).toBe(403);
    expect(dispatchMock).toHaveBeenCalledTimes(1);
    const evt = dispatchMock.mock.calls[0][0] as CustomEvent;
    expect(evt.type).toBe('cobil:mfa-enroll-required');
  });

  it('2. 403 + 다른 error → 이벤트 0회', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'MODULE_NOT_SUBSCRIBED' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiFetch('/api/protected');
    expect(res.status).toBe(403);
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it('3. 401 MFA_REQUIRED 기존 동작 영향 없음 — cobil:mfa-enroll-required 0회', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'MFA_REQUIRED' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const enrollDispatch = vi.fn();
    vi.stubGlobal('window', {
      dispatchEvent: (e: Event) => {
        if (e.type === 'cobil:mfa-enroll-required') enrollDispatch(e);
      },
      location: { pathname: '/ko/dashboard', assign: vi.fn(), href: '', origin: 'https://app.example.test' },
      localStorage: { removeItem: vi.fn() },
    });
    vi.stubGlobal('localStorage', { removeItem: vi.fn() });

    await apiFetch('/api/protected');
    expect(enrollDispatch).not.toHaveBeenCalled();
  });
});
