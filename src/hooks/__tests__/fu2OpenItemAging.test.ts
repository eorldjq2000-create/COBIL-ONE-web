// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { useAgingChart } from '@/hooks/useAgingChart';
import { useLedgerAllocations } from '@/hooks/finance/useLedgerAllocations';

const { v2Fetch } = vi.hoisted(() => ({ v2Fetch: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2Fetch }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (s: string) => s,
    formatCurrency: (n: number) => `${n}원`,
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      company_code: 'TEST_COMPANY_123',
      role: 'admin',
    },
    currentUser: { uid: 'user-1' },
  }),
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: () => async (url: string, init?: any) => {
    const data = await v2Fetch(url, init);
    return {
      ok: true,
      status: 200,
      json: async () => data,
    };
  },
  apiFetch: async (url: string, init?: any) => {
    const data = await v2Fetch(url, init);
    return {
      ok: true,
      status: 200,
      json: async () => data,
    };
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    v2Fetch.mockImplementation(async (path: string, init?: any) => {
      const headers = init?.headers;
      const headerCompany = headers instanceof Headers
        ? headers.get('x-company-id')
        : (headers && typeof headers === 'object' ? headers['x-company-id'] : undefined);
      const companyId = init?.companyId || headerCompany;

      if (!companyId || companyId !== 'TEST_COMPANY_123') {
        const err = new Error('Missing or invalid x-company-id header');
        (err as any).status = 400;
        throw err;
      }

      if (path.includes('/api/v2/engines/openitem/aging')) {
        const method = (init?.method || 'GET').toUpperCase();
        if (method !== 'GET') {
          const err = new Error('Method Not Allowed');
          (err as any).status = 400;
          throw err;
        }
        return {
          as_of: '2026-11-10',
          rows: [
            {
              party_id: 'party-uuid-1',
              account_id: 'acc-uuid-1',
              branch_id: null,
              ledger_side: 'AR',
              balance_krw: '1000000',
              buckets_krw: {
                '0_30': '600000',
                '31_60': '300000',
                '61_90': '100000',
                OVER_90: '0',
              },
            },
          ],
        };
      }

      if (path.includes('/api/v2/engines/openitem/run')) {
        const method = (init?.method || 'POST').toUpperCase();
        if (method !== 'POST') {
          const err = new Error('Method Not Allowed');
          (err as any).status = 400;
          throw err;
        }
        return {
          success: true,
          allocations_count: 1,
        };
      }

      const err = new Error(`Not Found: ${path}`);
      (err as any).status = 400;
      throw err;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should load aging analysis from v2 openitem aging engine', async () => {
    const { result } = renderHook(() => useAgingChart());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/engines/openitem/aging'),
      expect.anything()
    );
    expect(result.current.totalAR).toBe(1000000);
  });

  it('should execute allocation through v2 openitem run', async () => {
    const { result } = renderHook(() => useLedgerAllocations());

    await act(async () => {
      await result.current.applyAllocations('AR', [
        {
          debit_ref: 'a0000000-0000-4000-8000-000000000001',
          credit_ref: 'a0000000-0000-4000-8000-000000000002',
          amount: 50000,
        },
      ]);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/engines/openitem/run',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
