import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { PortalProvider, usePortal } from '@/components/portal/PortalContext';
import { PortalHeader } from '@/components/portal/PortalHeader';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  mockSupabaseSignIn: vi.fn(),
  mockSupabaseSignOut: vi.fn(),
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
  mockFetch: vi.fn(),
  path: '/ko/portal/login',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => mocks.path,
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    lang: 'ko',
    t: (str: string) => str,
  }),
}));

vi.mock('@/lib/v2/supabase', () => ({
  getSupabaseClient: () => ({
    auth: {
      signInWithPassword: mocks.mockSupabaseSignIn,
      signOut: mocks.mockSupabaseSignOut,
      getSession: mocks.mockGetSession,
      onAuthStateChange: (cb: any) => {
        mocks.mockOnAuthStateChange(cb);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  }),
}));

let profileResult: any = null;
let profileError: any = null;
function ProfileConsumer() {
  const { me, user, error, logout } = usePortal();
  profileResult = me;
  profileError = error;
  return (
    <div>
      <span data-testid="client-name">{me?.client_name}</span>
      <span data-testid="user-id">{user?.id}</span>
      <span data-testid="portal-error">{error}</span>
      <button onClick={() => logout()} data-testid="logout-btn">
        로그아웃
      </button>
    </div>
  );
}

describe('Portal Auth & Shell V2 Integration (PGR37-UU1) — errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    profileResult = null;
    global.fetch = mocks.mockFetch as any;
    mocks.mockSupabaseSignIn.mockResolvedValue({
      data: { user: { id: 'u-123', email: 'client@example.com' }, session: { access_token: 'token-abc' } },
      error: null,
    });
    mocks.mockSupabaseSignOut.mockResolvedValue({ error: null });
    mocks.mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'token-abc', user: { id: 'u-123', email: 'client@example.com' } } },
      error: null,
    });
    mocks.mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        principal_id: 'prin-1',
        company_id: 'comp-1',
        company_name: '테스트 본사',
        party_id: 'party-1',
        party_name: '테스트 거래처',
        client_name: '테스트 거래처',
        auth_user_id: 'u-123',
        status: 'ACTIVE',
        email: 'client@example.com',
      }),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('포털 계정이 아니면 로그아웃하고 안내한다', async () => {
    // 403 테스트
    mocks.mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ error: 'Forbidden' }),
    });

    render(
      <PortalProvider>
        <ProfileConsumer />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(mocks.mockSupabaseSignOut).toHaveBeenCalledTimes(1);
      expect(profileError).toBe('NOT_PORTAL_ACCOUNT');
      expect(profileResult).toBeNull();
    });

    cleanup();
    vi.clearAllMocks();

    // 401 테스트 (같은 시험에서 401 도 같은 결과)
    mocks.mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'token-abc', user: { id: 'u-123', email: 'client@example.com' } } },
      error: null,
    });
    mocks.mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Unauthorized' }),
    });

    render(
      <PortalProvider>
        <ProfileConsumer />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(mocks.mockSupabaseSignOut).toHaveBeenCalledTimes(1);
      expect(profileError).toBe('NOT_PORTAL_ACCOUNT');
      expect(profileResult).toBeNull();
    });
  });

  it('프로필 서버 오류(500)는 로그아웃하지 않는다', async () => {
    mocks.mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Internal Server Error' }),
    });

    render(
      <PortalProvider>
        <ProfileConsumer />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(profileError).toBe('FAILED_TO_LOAD_PROFILE');
      expect(mocks.mockSupabaseSignOut).not.toHaveBeenCalled();
    });
  });

  it('판매사 이름이 없으면 코빌원을 쓰지 않는다', async () => {
    mocks.mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        party_name: '테스트 거래처',
        client_name: '테스트 거래처',
      }),
    });

    render(
      <PortalProvider>
        <PortalHeader />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(screen.queryByText('코빌원')).toBeNull();
    });
  });
});
