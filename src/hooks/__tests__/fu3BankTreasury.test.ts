// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useBankReconcile } from '@/hooks/finance/useBankReconcile';
import { useTreasuryFlows } from '@/hooks/useTreasuryFlows';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'user-test-1', role: 'admin', company_code: 'test-company-123' }, currentViewBranchId: 'branch-test-1' }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (s: string) => s, formatCurrency: (n: number) => `${n.toLocaleString()} 원`, lang: 'ko' }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), query: vi.fn(), onSnapshot: vi.fn(() => () => {}),
  orderBy: vi.fn(), limit: vi.fn(), doc: vi.fn(),
  getDoc: vi.fn(async () => ({ data: () => ({}) })),
}));

vi.mock('@/lib/firebase', () => ({ db: {} }));

describe('F-U3: Bank Reconcile & Treasury v2 transition', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth('test-bearer-token').provider);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // Strict enforcement: reject if x-company-id is not provided or mismatched
      if (companyId !== 'test-company-123') {
        return new Response(JSON.stringify({ error: 'FORBIDDEN_MISSING_COMPANY' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // 1. Bankrec candidates endpoint
      if (url.includes('/api/v2/engines/bankrec/') && url.includes('/candidates')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        }
        return new Response(JSON.stringify({
          candidates: [{
            journal_line_id: '11111111-1111-4111-8111-111111111111',
            open_item_id: '22222222-2222-4222-8222-222222222222',
            amount_krw: '150000',
            posting_date: '2026-11-10',
            date_diff_days: 0,
            kind: 'ACCOUNT',
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      // 2. Treasury endpoint
      if (url === '/api/v2/finance/treasury' || url.startsWith('/api/v2/finance/treasury?')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({
            plan: {
              id: '33333333-3333-4333-8333-333333333333',
              version_no: 'v1.0',
              status: 'DRAFT',
              horizon_start: '2026-01-01',
              horizon_end: '2026-12-31',
            },
            items: [],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (method === 'POST') {
          const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          if (body.action === 'ADD_ITEMS') {
            return new Response(JSON.stringify({
              plan: { id: body.cash_flow_plan_id || '33333333-3333-4333-8333-333333333333' },
              items: body.items || [],
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
          }
          return new Response(JSON.stringify({ error: 'UNSUPPORTED_ACTION' }), { status: 400 });
        }
      }

      // 3. Bank-cards endpoint
      if (url.startsWith('/api/v2/finance/bank-cards')) {
        if (method === 'GET') {
          return new Response(JSON.stringify({
            items: [{
              id: '44444444-4444-4444-8444-444444444444',
              bank_code: '004',
              masked_account: '****1234',
              currency_code: 'KRW',
              row_version: '1',
            }],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (method === 'POST') {
          const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          if (body.action === 'REGISTER_ACCOUNT') {
            return new Response(JSON.stringify({
              id: '44444444-4444-4444-8444-444444444444',
              masked_account: '****1234',
              status: 'ACTIVE',
              row_version: '1',
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
          }
          return new Response(JSON.stringify({ error: 'UNSUPPORTED_ACTION' }), { status: 400 });
        }
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND: ' + url }), { status: 400 });
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should fetch bank reconciliation candidates from v2 engine', async () => {
    const { result } = renderHook(() => useBankReconcile('account-uuid-1', 'test-company-123'));

    await act(async () => {
      await result.current.candidates('tx-uuid-100');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/engines/bankrec/'),
      expect.anything()
    );
  });

  it('bankrec v2 호출에만 Bearer', async () => {
    const restore = setAuthProviderForTest(fakeAuth('tok-b').provider);
    try {
      const { result } = renderHook(() => useBankReconcile('account-uuid-1', 'test-company-123'));

      await act(async () => {
        await result.current.candidates('tx-uuid-100');
      });

      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/engines/bankrec/'),
        expect.anything()
      );

      const v2Call = fetchMock.mock.calls.find((call: any[]) =>
        String(call[0]).includes('/api/v2/engines/bankrec/')
      );
      expect(v2Call).toBeDefined();
      expect(new Headers(v2Call?.[1]?.headers).get('Authorization')).toBe('Bearer tok-b');

      const legacyCall = fetchMock.mock.calls.find((call: any[]) =>
        String(call[0]).includes('/api/finance/bank/transactions')
      );
      if (legacyCall) {
        expect(new Headers(legacyCall?.[1]?.headers).get('Authorization')).toBeNull();
      }
    } finally {
      restore();
    }
  });

  it('should submit treasury cash flow plan item to /api/v2/finance/treasury', async () => {
    const { result } = renderHook(() => useTreasuryFlows());

    await act(async () => {
      result.current.setAmount(50000);
      result.current.setFlowType('IN');
      result.current.setCategory('매출 수금');
      result.current.setMemo('테스트 입금');
    });

    await act(async () => {
      await result.current.handleCreateCashFlow({ preventDefault: () => {} } as React.FormEvent);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/finance/treasury',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"ADD_ITEMS"'),
      })
    );
  });
});
