// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SupportAccessPage from '../support-access/page';
import { setAuthProviderForTest } from '@/lib/v2/auth';

const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TEST_MEMBERSHIP_ID = '22222222-2222-4222-8222-222222222222';

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('SupportAccessPage Sessions UI tests', () => {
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

  it('세션 조회 응답의 ACTIVE 세션으로 배너를 띄우고 종료한다', async () => {
    let terminatedUrl: string | null = null;
    let capturedTermIdempKey: string | null = null;

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/impersonation/sessions/') && url.endsWith('/end') && method === 'POST') {
        terminatedUrl = url;
        capturedTermIdempKey = headers.get('idempotency-key') ?? headers.get('Idempotency-Key');
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (url.includes('/api/v2/impersonation/sessions') && method === 'GET' && !url.endsWith('/end')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: 's-1',
                status: 'ACTIVE',
                starts_at: '2026-11-11T00:00:00Z',
                expires_at: '2026-11-11T01:00:00Z',
                banner_text: '지원팀 열람 중',
                allowed_resources: [],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);

    expect(await screen.findByText('지원팀 열람 세션 진행 중')).toBeDefined();

    const endButton = await screen.findByRole('button', { name: /즉시 접속 강제 종료/ });
    fireEvent.click(endButton);

    await waitFor(() => {
      expect(terminatedUrl).toContain('/api/v2/impersonation/sessions/s-1/end');
    });
    expect(capturedTermIdempKey).toBeTruthy();
  });

  it('PENDING_MFA 만 있으면 배너가 없다', async () => {
    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v2/impersonation/sessions') && method === 'GET') {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: 's-2',
                status: 'PENDING_MFA',
                starts_at: '2026-11-11T00:00:00Z',
                expires_at: '2026-11-11T01:00:00Z',
                banner_text: '대기 중',
                allowed_resources: [],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);

    // 대기 후 배너 문구가 없어야 함
    await waitFor(() => {
      expect(screen.queryByText('지원팀 열람 세션 진행 중')).toBeNull();
    });
  });

  it('세션 조회가 실패해도 화면은 뜬다', async () => {
    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v2/impersonation/sessions') && method === 'GET') {
        return new Response(JSON.stringify({ error: 'INTERNAL_ERROR' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
      }

      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);

    await waitFor(() => {
      expect(screen.queryByText('지원팀 열람 세션 진행 중')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: /열람 코드 발급/ })).toBeDefined();
  });
});
