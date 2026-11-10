// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import OrdersDashboardContent from '../components/OrdersDashboardContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
    formatCurrency: (n: number) => `${n.toLocaleString()}원`,
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: 'COMP_TEST', role: 'admin' },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/components/common/BranchMultiSelect', () => ({
  default: () => <div data-testid="branch-multi-select" />,
}));

describe('OrdersDashboardContent UI (v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should load orders stats from /api/v2/analytics/dashboard and render KPI cards', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/analytics/dashboard')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
        }
        if (headers.get('x-company-id') !== 'COMP_TEST') {
          return new Response(JSON.stringify({ error: 'BAD_REQUEST' }), { status: 400 });
        }
        return jsonResponse({
          sales: {
            month_total: '1250000',
            month_count: 5,
            new_count: 5,
          },
          top_parties: [
            { party_id: 'p1', party_name: '테스트 거래처 A', amount: '800000' },
          ],
          production: { in_progress: 2, total: 4, pct: 50 },
          approvals: { pending: 3 },
          parties: { new_this_month: 2 },
          sales_hidden: false,
        });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<OrdersDashboardContent lang="ko" />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/analytics/dashboard'),
        expect.anything()
      );
    });

    expect(screen.getByText('이번 달 신규 수주 현황')).toBeDefined();
    expect(screen.getByText('테스트 거래처 A')).toBeDefined();
  });
});
