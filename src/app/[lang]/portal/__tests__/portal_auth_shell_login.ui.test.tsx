import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import PortalLoginPage from '../login/page';
import { PortalProvider } from '@/components/portal/PortalContext';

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

describe('Portal Auth & Shell V2 Integration (PGR37-UU1) — login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
  });

  afterEach(() => {
    cleanup();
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
