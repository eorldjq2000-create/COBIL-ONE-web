// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import MobileDashboardContent from '../components/MobileDashboardContent';
import { MobileClockInModal } from '@/components/mobile/modals/MobileClockInModal';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

let currentAppUser: any;

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: currentAppUser,
    currentUser: { getIdToken: async () => 'mock-token' },
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe('Mobile Dashboard & Clock In UI Tests (D-U8)', () => {
  let fetchMock: any;
  let restoreAuth: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    currentAppUser = {
      uid: 'user-mobile-1',
      company_code: 'COMP-A',
      user_name: '홍길동',
      role: 'staff',
      rank: '대리',
      branch_id: 'branch-1',
    };

    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (headers.get('x-company-id') !== 'COMP-A') {
        return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
      }

      if (url.includes('/api/v2/analytics/dashboard') && method === 'GET') {
        return new Response(
          JSON.stringify({
            sales: { month_total: '1245000000', month_count: 12 },
            expenses: { month_total: '45000000', month_count: 5 },
            production: { in_progress: 3, total: 5, pct: 60 },
            approvals: { pending: 2 },
            top_parties: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/engines/attendance/run') && method === 'POST') {
        const key = headers.get('Idempotency-Key');
        if (!key) {
          return new Response(JSON.stringify({ error: 'IDEMPOTENCY_KEY_REQUIRED' }), { status: 400 });
        }
        return new Response(
          JSON.stringify({
            starts_on: '2026-11-10',
            ends_on: '2026-11-10',
            written_days: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/engines/attendance') && method === 'GET') {
        return new Response(JSON.stringify({ rows: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    global.fetch = fetchMock;
  });

  afterEach(() => {
    cleanup();
    restoreAuth?.();
  });

  it('should clock in via /api/v2/engines/attendance/run with Idempotency-Key header', async () => {
    render(<MobileClockInModal isOpen={true} onClose={vi.fn()} />);

    const submitBtn = await screen.findByRole('button', { name: /출퇴근 체크/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const call = fetchMock.mock.calls.find((c: any[]) =>
        String(c[0]).includes('/api/v2/engines/attendance/run')
      );
      expect(call).toBeDefined();
    });

    const clockInCall = fetchMock.mock.calls.find((c: any[]) =>
      String(c[0]).includes('/api/v2/engines/attendance/run')
    );
    const clockInHeaders = Object.fromEntries(new Headers(clockInCall[1]?.headers).entries());
    const clockInRes = await fetchMock(clockInCall[0], clockInCall[1]);

    expect(clockInRes.status).toBe(200);
    expect(clockInHeaders['idempotency-key']).toBeDefined();
  });

  it('should load dashboard analytics via v2 analytics API', async () => {
    render(<MobileDashboardContent />);

    await waitFor(() => {
      const dashCall = fetchMock.mock.calls.find((c: any[]) =>
        String(c[0]).includes('/api/v2/analytics/dashboard')
      );
      expect(dashCall).toBeDefined();
    });

    expect(await screen.findByText(/홍길동 대리님/)).toBeDefined();
    expect(await screen.findByText('1,245,000,000원')).toBeDefined();
  });
});
