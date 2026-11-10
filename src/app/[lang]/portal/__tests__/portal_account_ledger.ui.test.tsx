import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import PortalAccountPage from '../account/page';
import PortalLedgerPage from '../ledger/page';
import { PasswordChangeCard } from '@/components/portal/PasswordChangeCard';
import * as authV2 from '@/lib/v2/auth';

interface CustomMatchers<R = unknown> { toBeInTheDocument(): R; toBeDisabled(): R; }
declare module 'vitest' {
  interface Assertion<T = any> extends CustomMatchers<T> {}
  interface AsymmetricMatchersContaining extends CustomMatchers {}
}
expect.extend({
  toBeInTheDocument: (el: unknown) => ({
    pass: Boolean(el && ((el as Element).ownerDocument?.contains(el as Element) ?? true)),
    message: () => 'expected element to be in document',
  }),
  toBeDisabled: (el: unknown) => ({
    pass: Boolean(el && (el as HTMLButtonElement).disabled),
    message: () => 'expected element to be disabled',
  }),
});

const mockRefreshMe = vi.fn().mockResolvedValue(undefined);
const mockLogout = vi.fn().mockResolvedValue(undefined);

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

vi.mock('@/components/portal/PortalContext', () => ({
  usePortal: () => ({
    me: { name: '홍길동', email: 'test@portal.com', client_name: '테스트 고객사', seller: { name: '본사' }, settings: { show_ledger: true } },
    user: { uid: 'u1' } as any,
    loading: false, error: null, refreshMe: mockRefreshMe, logout: mockLogout,
  }),
}));

describe('Portal Account and Ledger v2 Integration Tests', () => {
  let mockFetch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch = vi.spyOn(global, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input.url;
      const method = init?.method || 'GET';
      if (url === '/api/v2/portal/me' && method === 'PATCH') {
        return new Response(JSON.stringify({ ok: true, name: '이순신' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('/api/v2/portal/ledger') && method === 'GET') {
        return new Response(JSON.stringify({ balance: 500000, as_of: '2026-11-10', opening_balance: 100000, entries: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url === '/api/portal/auth/password' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true, custom_token: 'new-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    });
  });

  afterEach(() => {
    cleanup();
    mockFetch.mockRestore();
  });

  it('should update contact name with idempotency key and fetch ledger balance from v2', async () => {
    const { unmount } = render(<PortalAccountPage />);
    fireEvent.change(screen.getByPlaceholderText('담당자 이름'), { target: { value: '이순신' } });
    fireEvent.click(screen.getByRole('button', { name: '수정' }));

    await waitFor(() => {
      expect(screen.getByText('이름이 성공적으로 저장되었습니다.')).toBeInTheDocument();
    });
    expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/me', expect.objectContaining({
      method: 'PATCH',
      headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    }));
    unmount();

    render(<PortalLedgerPage />);
    const inputs = screen.getAllByDisplayValue(/20\d\d-\d\d-\d\d/);
    fireEvent.change(inputs[0], { target: { value: '2026-08-01' } });
    fireEvent.change(inputs[1], { target: { value: '2026-11-10' } });
    fireEvent.click(screen.getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/ledger?from=2026-08-01&to=2026-11-10', expect.anything());
    });
  });

  it('should preserve Idempotency-Key across retries for contact name update', async () => {
    let callCount = 0;
    mockFetch.mockImplementation(async (input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === '/api/v2/portal/me' && init?.method === 'PATCH') {
        callCount++;
        if (callCount === 1) return new Response(JSON.stringify({ error: 'FAIL' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
        return new Response(JSON.stringify({ ok: true, name: '이순신' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    render(<PortalAccountPage />);
    fireEvent.change(screen.getByPlaceholderText('담당자 이름'), { target: { value: '이순신' } });
    const submitBtn = screen.getByRole('button', { name: '수정' });
    fireEvent.click(submitBtn);

    await waitFor(() => { expect(mockFetch).toHaveBeenCalledTimes(1); });
    const firstKey = mockFetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
    expect(firstKey).toBeTruthy();

    fireEvent.click(submitBtn);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalledTimes(2); });
    const secondKey = mockFetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];
    expect(secondKey).toBe(firstKey);
  });

  it('calls changePassword without /api/portal/auth/password fetch and prevents double submits', async () => {
    let resolveChange!: () => void;
    const pendingPromise = new Promise<void>((res) => { resolveChange = res; });
    const changePasswordSpy = vi.spyOn(authV2, 'changePassword').mockReturnValue(pendingPromise);

    render(<PasswordChangeCard />);
    fireEvent.change(screen.getByPlaceholderText('현재 비밀번호'), { target: { value: 'OldPass123!' } });
    fireEvent.change(screen.getByPlaceholderText('새 비밀번호'), { target: { value: 'NewPass123!' } });
    fireEvent.change(screen.getByPlaceholderText('새 비밀번호 확인'), { target: { value: 'NewPass123!' } });
    const changeBtn = screen.getByRole('button', { name: '비밀번호 변경' });

    fireEvent.click(changeBtn);
    expect(changePasswordSpy).toHaveBeenCalledTimes(1);
    const pwFetchCalls = mockFetch.mock.calls.filter((c: any) => c[0] === '/api/portal/auth/password');
    expect(pwFetchCalls.length).toBe(0);

    fireEvent.click(changeBtn);
    expect(changePasswordSpy).toHaveBeenCalledTimes(1);
    expect(changeBtn).toBeDisabled();

    resolveChange();
    await waitFor(() => {
      expect(screen.getByText('비밀번호가 안전하게 변경되었습니다.')).toBeInTheDocument();
    });
  });

  it('displays specific error messages for auth error codes', async () => {
    const changePasswordSpy = vi.spyOn(authV2, 'changePassword');
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ code: 'reauthentication_needed' }, '보안을 위해 다시 로그인한 뒤 비밀번호를 바꿔 주세요.'],
      [{ code: 'weak_password' }, '새 비밀번호가 보안 기준(12자 이상, 대·소문자·숫자·기호)에 맞지 않습니다.'],
      [{ code: 'same_password' }, '지금 비밀번호와 다른 비밀번호를 입력해 주세요.'],
      [{ code: 'invalid_credentials' }, '현재 비밀번호가 올바르지 않습니다.'],
    ];
    for (const [err, expectedMsg] of cases) {
      changePasswordSpy.mockRejectedValueOnce(err);
      const { unmount } = render(<PasswordChangeCard />);
      fireEvent.change(screen.getByPlaceholderText('현재 비밀번호'), { target: { value: 'curr-pw' } });
      fireEvent.change(screen.getByPlaceholderText('새 비밀번호'), { target: { value: 'new-pw' } });
      fireEvent.change(screen.getByPlaceholderText('새 비밀번호 확인'), { target: { value: 'new-pw' } });
      fireEvent.click(screen.getByRole('button', { name: '비밀번호 변경' }));
      await waitFor(() => {
        expect(screen.getByText(expectedMsg)).toBeInTheDocument();
      });
      unmount();
    }
  });
});
