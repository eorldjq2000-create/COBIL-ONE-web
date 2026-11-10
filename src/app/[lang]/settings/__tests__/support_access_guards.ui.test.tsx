// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SupportAccessPage from '../support-access/page';
import { setAuthProviderForTest } from '@/lib/v2/auth';

const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TEST_MEMBERSHIP_ID = '22222222-2222-4222-8222-222222222222';
const TEST_GRANT_ID = '44444444-4444-4444-8444-444444444444';

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('SupportAccessPage v2 UI tests — guards', () => {
  const mockFetch = vi.fn<typeof fetch>();
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    mockUseAuth.mockReturnValue({
      appUser: { uid: 'u-support-test', role: 'admin', company_code: TEST_COMPANY_ID, rank: '대표이사', permission_level: 5 },
      me: { currentCompanyId: TEST_COMPANY_ID, memberships: [{ companyId: TEST_COMPANY_ID, membershipId: TEST_MEMBERSHIP_ID, memberId: 'mem-1', status: 'ACTIVE' }] },
      currentViewBranchId: null,
    });
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({ data: { session: { access_token: 'test-valid-jwt' } as any }, error: null }),
      signInWithPassword: vi.fn(), signInWithOAuth: vi.fn(), signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
    vi.unstubAllGlobals();
  });

  it('상태 조회 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다', async () => {
    mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ error: 'INTERNAL_ERROR' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    expect(await screen.findByText('지원 접속 상태를 불러오지 못했습니다.')).toBeDefined();
    const legacyCalls = mockFetch.mock.calls.filter(([input]) => String(input).includes('/api/settings/support-access'));
    expect(legacyCalls.length).toBe(0);
  });

  it('취소할 허가가 없으면 옛 DELETE 를 부르지 않는다', async () => {
    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ active_grant: { max_minutes: 30 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/settings/support-access') && method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    const cancelButton = await screen.findByRole('button', { name: /코드 취소/ });
    fireEvent.click(cancelButton);

    await waitFor(() => {
      const deleteCalls = mockFetch.mock.calls.filter(([input, init]) =>
        String(input).includes('/api/settings/support-access') && (init?.method ?? 'GET').toUpperCase() === 'DELETE'
      );
      expect(deleteCalls.length).toBe(0);
    });
  });

  it('취소 실패 뒤 재시도는 같은 Idempotency-Key', async () => {
    const capturedKeys: (string | null)[] = [];
    let cancelCount = 0;
    let currentGrantId = TEST_GRANT_ID;

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/r/support-access/') && url.endsWith('/cancel') && method === 'POST') {
        cancelCount++;
        const idempKey = headers.get('idempotency-key') ?? headers.get('Idempotency-Key');
        capturedKeys.push(idempKey);
        if (cancelCount === 1) {
          return new Response(JSON.stringify({ error: 'TEMPORARY_ERROR' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(
          JSON.stringify({ rows: [{ id: currentGrantId, status: 'ACTIVE', max_minutes: 30 }], limit: 50, offset: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    const cancelButton = await screen.findByRole('button', { name: /코드 취소/ });

    fireEvent.click(cancelButton);
    await waitFor(() => { expect(cancelCount).toBe(1); });
    expect(capturedKeys[0]).toBeTruthy();

    fireEvent.click(cancelButton);
    await waitFor(() => { expect(cancelCount).toBe(2); });
    expect(capturedKeys[1]).toBe(capturedKeys[0]);

    currentGrantId = '55555555-5555-5555-8555-555555555555';
    fireEvent.click(cancelButton);
    await waitFor(() => { expect(cancelCount).toBe(3); });
    expect(capturedKeys[2]).toBeTruthy();
    expect(capturedKeys[2]).not.toBe(capturedKeys[0]);
  });

  it('멤버십 id 를 모르면 발급하지 않는다', async () => {
    mockUseAuth.mockReturnValue({
      appUser: { uid: 'u-support-test', role: 'admin', company_code: TEST_COMPANY_ID, rank: '대표이사', permission_level: 5 },
      me: { currentCompanyId: TEST_COMPANY_ID, memberships: [] },
      currentViewBranchId: null,
    });

    mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ rows: [], limit: 50, offset: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    const issueButton = await screen.findByRole('button', { name: /열람 코드 발급/ });
    expect((issueButton as HTMLButtonElement).disabled).toBe(true);

    expect(await screen.findByText('이 회사의 구성원 정보를 찾지 못해 열람 코드를 발급할 수 없습니다.')).toBeDefined();

    const approvalCalls = mockFetch.mock.calls.filter(([input, init]) =>
      String(input).includes('/api/v2/impersonation/approvals') && (init?.method ?? 'GET').toUpperCase() === 'POST'
    );
    expect(approvalCalls.length).toBe(0);
  });
});
