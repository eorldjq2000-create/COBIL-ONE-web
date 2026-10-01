import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  mockAuth: {
    currentUser: null as any,
  },
}));

vi.mock('@/lib/firebase', () => ({
  auth: mocks.mockAuth,
}));

import { apiFetch } from './apiClient';

describe('apiClient email verification retry', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    mocks.mockAuth.currentUser = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('① 403 EMAIL_NOT_VERIFIED + reload 후 인증됨: fetch 2회, 두 번째 Authorization이 새 토큰', async () => {
    const mockUser = {
      emailVerified: false,
      reload: vi.fn().mockImplementation(async () => {
        mockUser.emailVerified = true;
      }),
      getIdToken: vi.fn().mockImplementation(async (forceRefresh) => {
        if (forceRefresh) return 'new-token-123';
        return 'old-token-000';
      }),
    };
    mocks.mockAuth.currentUser = mockUser;

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const res = await apiFetch('/api/orders');
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockUser.reload).toHaveBeenCalledTimes(1);
    expect(mockUser.getIdToken).toHaveBeenCalledWith(true);

    const firstCallHeaders = fetchMock.mock.calls[0][1].headers;
    const secondCallHeaders = fetchMock.mock.calls[1][1].headers;
    expect(firstCallHeaders['Authorization']).toBe('Bearer old-token-000');
    expect(secondCallHeaders['Authorization']).toBe('Bearer new-token-123');
  });

  it('② reload 후에도 미인증: fetch 1회만 실행하고 원래 403 응답 반환', async () => {
    const mockUser = {
      emailVerified: false,
      reload: vi.fn().mockImplementation(async () => {
        mockUser.emailVerified = false;
      }),
      getIdToken: vi.fn().mockImplementation(async () => 'old-token-000'),
    };
    mocks.mockAuth.currentUser = mockUser;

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
    expect(mockUser.reload).toHaveBeenCalledTimes(1);
    expect(mockUser.getIdToken).toHaveBeenCalledWith(true);
  });

  it('③ 재시도 응답도 403: 무한 반복 없이 1회 재시도(총 2회 fetch) 후 403 반환', async () => {
    const mockUser = {
      emailVerified: false,
      reload: vi.fn().mockImplementation(async () => {
        mockUser.emailVerified = true;
      }),
      getIdToken: vi.fn().mockImplementation(async (forceRefresh) => {
        if (forceRefresh) return 'new-token-123';
        return 'old-token-000';
      }),
    };
    mocks.mockAuth.currentUser = mockUser;

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'EMAIL_NOT_VERIFIED' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const res = await apiFetch('/api/orders');
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EMAIL_NOT_VERIFIED');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockUser.reload).toHaveBeenCalledTimes(1);
  });
});
