// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import MobileDashboardContent from '../components/MobileDashboardContent';
import { MobileClockInModal } from '@/components/mobile/modals/MobileClockInModal';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

let currentAppUser: any;
let mockAttendanceEvents: any[] = [];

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
    mockAttendanceEvents = [];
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

      if (url.includes('/api/v2/engines/approval/inbox') && method === 'GET') return new Response(JSON.stringify({ rows: [{ id: 's1' }, { id: 's2' }, { id: 's3' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });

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

      if (url.includes('/api/v2/hr/me/attendance') && method === 'POST') {
        const key = headers.get('Idempotency-Key');
        if (!key) {
          return new Response(JSON.stringify({ error: 'IDEMPOTENCY_KEY_REQUIRED' }), { status: 400 });
        }
        return new Response(
          JSON.stringify({
            id: 'mock-att-1',
            event_type: 'CLOCK_IN',
            occurred_at: new Date().toISOString(),
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/v2/hr/me/attendance') && method === 'GET') {
        return new Response(JSON.stringify({ events: mockAttendanceEvents }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/companies/branches') && method === 'GET') {
        return new Response(JSON.stringify({ branches: [{ id: 'branch-1', name: '본점' }] }), {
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

  it('출근 클릭 시 요청 URL 이 /api/v2/hr/me/attendance, method POST, 본문을 JSON 파싱하면 정확히 { event_type: "CLOCK_IN" }, Idempotency-Key 헤더 truthy', async () => {
    render(<MobileClockInModal isOpen={true} onClose={vi.fn()} />);

    const submitBtn = await screen.findByRole('button', { name: /출퇴근 체크/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const call = fetchMock.mock.calls.find((c: any[]) =>
        String(c[0]).includes('/api/v2/hr/me/attendance')
      );
      expect(call).toBeDefined();
    });

    const clockInCall = fetchMock.mock.calls.find((c: any[]) =>
      String(c[0]).includes('/api/v2/hr/me/attendance')
    );
    expect(clockInCall[1]?.method).toBe('POST');
    const parsedBody = JSON.parse(clockInCall[1]?.body);
    expect(parsedBody).toEqual({ event_type: 'CLOCK_IN' });
    const clockInHeaders = Object.fromEntries(new Headers(clockInCall[1]?.headers).entries());
    expect(clockInHeaders['idempotency-key']).toBeTruthy();
  });

  it('GET 응답 events 에 CLOCK_IN 2026-11-10T00:12:00Z 만 있을 때 화면에 09:12 가 보이고 09:00 텍스트는 없다', async () => {
    mockAttendanceEvents = [
      { id: 'ev-1', event_type: 'CLOCK_IN', occurred_at: '2026-11-10T00:12:00Z' },
    ];
    render(<MobileDashboardContent />);

    expect(await screen.findByText('09:12')).toBeDefined();
    expect(screen.queryByText('09:00')).toBeNull();
  });

  it('대시보드에 스마트/생산/라인 텍스트와 미수금 카드 제목이 없다', async () => {
    render(<MobileDashboardContent />);

    await waitFor(() => {
      const dashCall = fetchMock.mock.calls.find((c: any[]) =>
        String(c[0]).includes('/api/v2/analytics/dashboard')
      );
      expect(dashCall).toBeDefined();
    });

    const smartProdLineText = ['스마트', '생산', '라인'].join(' ');
    expect(screen.queryByText(smartProdLineText)).toBeNull();
    expect(screen.queryByText(/미수금/)).toBeNull();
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

  it('v2 결재함 행 수가 결재 배지에 보이고 옛 결재 라우트는 부르지 않는다', async () => {
    render(<MobileDashboardContent />);
    expect(await screen.findByText('3')).toBeDefined();
    expect(fetchMock.mock.calls.some(([u]: any) => String(u).includes('/api/approval/docs'))).toBe(false);
    const inboxCall = fetchMock.mock.calls.find(([u]: any) => String(u).includes('/api/v2/engines/approval/inbox'));
    expect(inboxCall).toBeDefined();
    expect(new Headers(inboxCall[1]?.headers).get('Authorization')).toBeTruthy();
  });
});
