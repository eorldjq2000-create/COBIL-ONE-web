// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import MobileDashboardContent from '../components/MobileDashboardContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { toast } from 'sonner';

let currentAppUser: any;
let mockAttendanceEvents: any[] = [];

const authContextValue = {
  get appUser() { return currentAppUser; },
  currentUser: { getIdToken: async () => 'mock-token' },
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => authContextValue,
}));

const langContextValue = { t: (k: string) => k };
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => langContextValue,
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    error: (...args: any[]) => mockToastError(...args),
    success: (...args: any[]) => mockToastSuccess(...args),
  },
}));

describe('Mobile Dashboard 409 State Recovery UI Test', () => {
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
        mockAttendanceEvents = [
          {
            id: 'mock-att-1',
            event_type: 'CLOCK_IN',
            occurred_at: new Date().toISOString(),
          },
        ];
        return new Response(
          JSON.stringify({
            error: { code: 'ALREADY_CLOCKED_IN', message: '이미 출근 처리되었습니다' },
            code: 'ALREADY_CLOCKED_IN',
            message: '이미 출근 처리되었습니다',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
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

  it('출근 409 뒤 오늘 기록을 다시 읽어 버튼이 퇴근으로 바뀐다', async () => {
    render(<MobileDashboardContent />);

    const punchBtn = await screen.findByRole('button', { name: /1-Tap 출근하기/i });
    expect(punchBtn).toBeDefined();

    const getCallsBefore = fetchMock.mock.calls.filter((c: any[]) => {
      const u = String(c[0]);
      const m = (c[1]?.method || 'GET').toUpperCase();
      return u.includes('/api/v2/hr/me/attendance') && m === 'GET';
    }).length;

    fireEvent.click(punchBtn);

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledTimes(1);
    });

    const getCallsAfter = fetchMock.mock.calls.filter((c: any[]) => {
      const u = String(c[0]);
      const m = (c[1]?.method || 'GET').toUpperCase();
      return u.includes('/api/v2/hr/me/attendance') && m === 'GET';
    }).length;

    expect(getCallsAfter).toBe(getCallsBefore + 1);

    const checkOutBtn = await screen.findByRole('button', { name: /퇴근하기/i });
    expect(checkOutBtn).toBeDefined();
  });
});
