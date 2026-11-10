// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CustomDashboardTab from '../CustomDashboardTab';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
    formatCurrency: (val: number) => String(val),
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'user-123', company_code: 'COMP_001' },
  }),
}));

vi.mock('@/contexts/GuideTourContext', () => ({
  useGuideTour: () => ({
    startTour: vi.fn(),
    openManual: vi.fn(),
  }),
}));

vi.mock('@/hooks/useFinanceDashboard', () => ({
  useFinanceDashboard: () => ({
    accumRevenue: 1000000,
    netIncome: 200000,
    loading: false,
  }),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock('@/components/dashboard/InventoryTab', () => ({
  default: () => <div data-testid="mock-inventory-tab">Inventory Tab</div>,
}));

vi.mock('@/components/common/WelcomeTourPrompt', () => ({
  default: () => null,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function getHeader(headers: HeadersInit | undefined, key: string): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(key);
  }
  const rec = headers as Record<string, string>;
  return rec[key] ?? rec[key.toLowerCase()] ?? null;
}

describe('Custom Dashboard v2 UI Integration', () => {
  const mockFetch = vi.fn<typeof fetch>();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);

    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const companyId = getHeader(init?.headers, 'x-company-id');

      if (url === '/api/v2/analytics/dashboard') {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405 });
        }
        if (companyId !== 'COMP_001') {
          return new Response(JSON.stringify({ error: 'Missing or Invalid x-company-id' }), { status: 400 });
        }
        return new Response(
          JSON.stringify({
            sales: { month_total: '5000000', month_count: 12, new_count: 12 },
            production: { in_progress: 3, total: 8, pct: 38 },
            approvals: { pending: 2 },
            top_parties: [],
            parties: { new_this_month: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/v2/me') {
        if (method === 'GET') {
          return new Response(
            JSON.stringify({
              dashboard_widgets: {
                finance: true,
                sales: true,
                warehouse: true,
                mes: true,
                approval: true,
                qms: true,
                hr: true,
                oee: true,
                cashflow: true,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (method === 'PATCH') {
          if (companyId !== 'COMP_001') {
            return new Response(JSON.stringify({ error: 'Missing or Invalid x-company-id' }), { status: 400 });
          }
          const idempotencyKey = getHeader(init?.headers, 'Idempotency-Key');
          if (!idempotencyKey) {
            return new Response(JSON.stringify({ error: 'Missing Idempotency-Key' }), { status: 400 });
          }
          return new Response(
            JSON.stringify({ success: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      return new Response(JSON.stringify({ error: 'Not Found' }), { status: 404 });
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should save widget visibility via /api/v2/me and load summaries from /api/v2/analytics/dashboard', async () => {
    render(<CustomDashboardTab inventoryTabProps={{} as any} />);

    // 대시보드 로드 시 /api/v2/analytics/dashboard 호출 단언
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/analytics/dashboard', expect.anything());
    });

    // 위젯 설정 열기/구성 편집 버튼 찾기
    const editBtn = await screen.findByRole('button', { name: /위젯 구성 편집|위젯 설정 열기/ });
    fireEvent.click(editBtn);

    // 모달 내 저장 버튼 클릭
    const saveBtn = await screen.findByRole('button', { name: /위젯 구성 저장/ });
    fireEvent.click(saveBtn);

    // 위젯 설정 저장 시 PATCH /api/v2/me 호출 단언
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/v2/me',
        expect.objectContaining({ method: 'PATCH' })
      );
    });

    const patchCall = mockFetch.mock.calls.find(
      (c) => String(c[0]) === '/api/v2/me' && (c[1]?.method || '').toUpperCase() === 'PATCH'
    );
    expect(patchCall).toBeDefined();
    const idemKey = getHeader(patchCall?.[1]?.headers, 'Idempotency-Key');
    expect(idemKey).toBeTruthy();
  });
});
