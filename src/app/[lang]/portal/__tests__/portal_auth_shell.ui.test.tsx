import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import PortalLoginPage from '../login/page';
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

describe('Portal Auth & Shell V2 Integration (PGR37-UU1)', () => {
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

  it('should authenticate portal user via supabase and load principal profile from /api/v2/portal/me', async () => {
    render(<PortalLoginPage />);

    const emailInput = screen.getByPlaceholderText('이메일');
    const passwordInput = screen.getByPlaceholderText('비밀번호');
    const submitButton = screen.getByRole('button', { name: /로그인/i });

    fireEvent.change(emailInput, { target: { value: 'client@example.com' } });
    fireEvent.change(passwordInput, { target: { value: 'secretPassword' } });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(mocks.mockSupabaseSignIn).toHaveBeenCalledWith({
        email: 'client@example.com',
        password: 'secretPassword',
      });
    });

    render(
      <PortalProvider>
        <ProfileConsumer />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(mocks.mockFetch).toHaveBeenCalledWith('/api/v2/portal/me', expect.anything());
    });

    await waitFor(() => {
      expect(profileResult?.client_name).toBe('테스트 거래처');
    });
  });

  it('should perform portal logout through Supabase Auth signOut', async () => {
    render(
      <PortalProvider>
        <ProfileConsumer />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(profileResult?.client_name).toBe('테스트 거래처');
    });

    const logoutBtn = screen.getByTestId('logout-btn');
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(mocks.mockSupabaseSignOut).toHaveBeenCalled();
    });
  });

  it('PortalHeader renders company name and client name from v2 principal profile', async () => {
    render(
      <PortalProvider>
        <PortalHeader />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/테스트 본사/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/테스트 거래처/i).length).toBeGreaterThan(0);
    });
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

  it('로그인 화면: 이메일 미인증 및 오류 안내', async () => {
    // 1) signInWithPassword 가 { code: 'email_not_confirmed' } 던질 때
    mocks.mockSupabaseSignIn.mockRejectedValueOnce({ code: 'email_not_confirmed' });

    render(<PortalLoginPage />);

    const emailInput = screen.getByPlaceholderText('이메일');
    const passwordInput = screen.getByPlaceholderText('비밀번호');
    const submitButton = screen.getByRole('button', { name: /로그인/i });

    fireEvent.change(emailInput, { target: { value: 'unconfirmed@example.com' } });
    fireEvent.change(passwordInput, { target: { value: 'password123' } });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText('이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요.')).toBeDefined();
    });

    cleanup();

    // 2) 일반 오류일 때
    mocks.mockSupabaseSignIn.mockRejectedValueOnce(new Error('Invalid password'));

    render(<PortalLoginPage />);

    const emailInput2 = screen.getByPlaceholderText('이메일');
    const passwordInput2 = screen.getByPlaceholderText('비밀번호');
    const submitButton2 = screen.getByRole('button', { name: /로그인/i });

    fireEvent.change(emailInput2, { target: { value: 'wrong@example.com' } });
    fireEvent.change(passwordInput2, { target: { value: 'wrongpassword' } });
    fireEvent.click(submitButton2);

    await waitFor(() => {
      expect(screen.getByText('이메일 또는 비밀번호가 올바르지 않습니다.')).toBeDefined();
    });

    cleanup();

    // 3) PortalContext error가 NOT_PORTAL_ACCOUNT 일 때 로그인 화면 안내
    mocks.mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ error: 'Forbidden' }),
    });

    render(
      <PortalProvider>
        <PortalLoginPage />
      </PortalProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('포털 계정이 아닙니다. 거래처 포털 초대 메일의 계정으로 로그인해 주세요.')).toBeDefined();
    });
  });
});
