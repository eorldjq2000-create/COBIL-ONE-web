// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SupportAccessPage from '../support-access/page';
import { setAuthProviderForTest } from '@/lib/v2/auth';

const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TEST_MEMBERSHIP_ID = '22222222-2222-4222-8222-222222222222';
const TEST_SESSION_ID = '33333333-3333-4333-8333-333333333333';
const TEST_GRANT_ID = '44444444-4444-4444-8444-444444444444';

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('SupportAccessPage v2 UI tests', () => {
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

  it('should issue 6-digit support access code via /api/v2/impersonation/approvals with company wide check', async () => {
    let capturedRes: { status: number; body: any; headers: Headers } | null = null;
    let capturedIdempotencyKey: string | null = null;

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/impersonation/approvals') && method === 'POST') {
        const companyId = headers.get('x-company-id');
        capturedIdempotencyKey = headers.get('idempotency-key') ?? headers.get('Idempotency-Key');
        if (companyId !== TEST_COMPANY_ID) {
          return new Response(JSON.stringify({ error: 'COMPANY_ID_MISMATCH' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        const resHeaders = new Headers({ 'Content-Type': 'application/json', 'x-company-id': companyId ?? '' });
        const resBody = { approval_id: 'appr-12345678', code: '839201', expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() };
        capturedRes = { status: 201, body: resBody, headers: resHeaders };
        return new Response(JSON.stringify(resBody), { status: 201, headers: resHeaders });
      }
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(JSON.stringify({ rows: [], limit: 50, offset: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    const issueButton = await screen.findByRole('button', { name: /열람 코드 발급/ });
    fireEvent.click(issueButton);

    await waitFor(() => { expect(capturedRes).not.toBeNull(); }, { timeout: 2000 });
    const res = capturedRes!;
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^\d{6}$/);
    expect(res.headers.get('x-company-id')).toBe(TEST_COMPANY_ID);
    expect(capturedIdempotencyKey).toBeTruthy();
    expect(await screen.findByText('839201')).toBeDefined();
  });

  it('should terminate active support session via /api/v2/impersonation/sessions/[id]/end with Idempotency-Key', async () => {
    let terminatedSessionId: string | null = null;
    let capturedTermIdempKey: string | null = null;

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/impersonation/sessions/') && url.endsWith('/end') && method === 'POST') {
        const parts = url.split('/');
        terminatedSessionId = parts[parts.length - 2];
        capturedTermIdempKey = headers.get('idempotency-key') ?? headers.get('Idempotency-Key');
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/impersonation/sessions') && method === 'GET') {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: TEST_SESSION_ID,
                status: 'ACTIVE',
                starts_at: '2026-11-11T00:00:00Z',
                expires_at: '2026-11-11T01:00:00Z',
                banner_text: '',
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
    const endButton = await screen.findByRole('button', { name: /즉시 접속 강제 종료/ });
    fireEvent.click(endButton);

    await waitFor(() => { expect(terminatedSessionId).toBe(TEST_SESSION_ID); });
    expect(capturedTermIdempKey).toBeTruthy();
  });

  it('should cancel active grant via /api/v2/r/support-access/[id]/cancel', async () => {
    let cancelledGrantId: string | null = null;

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/api/v2/r/support-access/') && url.endsWith('/cancel') && method === 'POST') {
        const parts = url.split('/');
        cancelledGrantId = parts[parts.length - 2];
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/r/support-access')) {
        return new Response(
          JSON.stringify({ rows: [{ id: TEST_GRANT_ID, status: 'ACTIVE', max_minutes: 30 }], limit: 50, offset: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ active_grant: null, active_session: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(<SupportAccessPage />);
    const cancelButton = await screen.findByRole('button', { name: /코드 취소/ });
    fireEvent.click(cancelButton);

    await waitFor(() => { expect(cancelledGrantId).toBe(TEST_GRANT_ID); });
  });
});
