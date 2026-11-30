// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useBudgetControl } from '@/hooks/useBudgetControl';
import { useExpenseDashboard } from '@/hooks/useExpenseDashboard';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: 'COMP_TEST' },
    currentViewBranchId: null,
  }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, formatCurrency: (v: number) => `${v}` }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('month=2026-11'),
  usePathname: () => '/ko/finance/expenses',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: vi.fn(() => vi.fn()),
}));

describe('F-U4: 예산 관리, 법인카드 & 경비 v2 전환 테스트', () => {
  let fetchMock: any;

  beforeEach(() => {
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const headers = (init?.headers as Record<string, string>) || {};
      const companyId = headers['x-company-id'] || headers['X-Company-Id'];

      if (!companyId || companyId !== 'COMP_TEST') {
        return { ok: false, status: 400, json: async () => ({ error: 'Missing x-company-id' }) };
      }

      if (url.includes('/api/v2/r/budgets') && method === 'GET') {
        return { ok: true, status: 200, json: async () => ({ rows: [{ id: 'bgt-2026', fiscal_year: 2026 }] }) };
      }

      if (url.includes('/api/v2/engines/budget') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            year: '2026',
            month: '2026-11',
            scope: 'ALL',
            can_write: true,
            controlled_accounts: [],
            lines: [],
            unassigned: null,
            post_review_count: 0,
            totals: { total_allocated: 0, actual: 0, pending: 0, rate: 0 },
          }),
        };
      }

      if (url === '/api/v2/finance/expenses' && method === 'POST') {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        if (body.action !== 'SAVE') {
          return { ok: false, status: 400, json: async () => ({ error: 'Invalid action' }) };
        }
        return { ok: true, status: 200, json: async () => ({ id: 'exp-new-001', status: 'DRAFT' }) };
      }

      if (url === '/api/v2/finance/budget-lines' && method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }

      return { ok: false, status: 400, json: async () => ({ error: 'Not Found' }) };
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('should query budget execution from v2 budget engine', async () => {
    const { result } = renderHook(() => useBudgetControl());
    await act(async () => {
      await result.current.fetchBudget('2026', '2026-11');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/engines/budget'),
      expect.anything()
    );
  });

  it('v2 예산 조회에 Supabase Bearer 를 붙인다', async () => {
    const restore = setAuthProviderForTest(fakeAuth('tok-a').provider);
    try {
      const { result } = renderHook(() => useBudgetControl());
      await act(async () => {
        await result.current.fetchBudget('2026', '2026-11');
      });
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/engines/budget'),
        expect.anything()
      );
      const budgetCall = fetchMock.mock.calls.find((call: any[]) =>
        String(call[0]).includes('/api/v2/engines/budget')
      );
      expect(budgetCall).toBeDefined();
      expect(new Headers(budgetCall[1]?.headers).get('Authorization')).toBe('Bearer tok-a');
    } finally {
      restore();
    }
  });

  it('should submit manual expense to /api/v2/finance/expenses', async () => {
    const { result } = renderHook(() => useExpenseDashboard());
    await act(async () => {
      await result.current.handleAddExpense({
        expense_date: '2026-11-10',
        amount_krw: '50000',
        account_id: '11111111-1111-4111-8111-111111111111',
      });
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/finance/expenses',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('should allocate budget via /api/v2/finance/budget-lines', async () => {
    const { result } = renderHook(() => useBudgetControl());
    await act(async () => {
      await result.current.allocateBudget({
        action: 'SAVE',
        budget_id: '22222222-2222-4222-8222-222222222222',
        row_version: 1,
        control_mode: 'WARN',
        lines: [
          {
            account_id: '11111111-1111-4111-8111-111111111111',
            period_no: 11,
            amount_krw: '1000000',
          },
        ],
      });
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/finance/budget-lines',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
