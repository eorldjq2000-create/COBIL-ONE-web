// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useAgingChart } from '@/hooks/useAgingChart';
import { useLedgerAllocations } from '@/hooks/finance/useLedgerAllocations';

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

vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: vi.fn(async () => 'mock-access-token'),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations)', () => {
  let fetchMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지
      // 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다.
      if (!companyId || companyId !== 'TEST_COMPANY_123') {
        return new Response(JSON.stringify({ error: 'Missing or invalid x-company-id header' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/engines/openitem/aging')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 400 });
        }
        return new Response(JSON.stringify({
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
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/engines/openitem/run')) {
        if (method !== 'POST') {
          return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 400 });
        }
        return new Response(JSON.stringify({
          success: true,
          allocations_count: 1,
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: `Not Found: ${url}` }), { status: 400 });
    });

    global.fetch = fetchMock;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should load aging analysis from v2 openitem aging engine', async () => {
    const { result } = renderHook(() => useAgingChart());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/engines/openitem/aging'),
      expect.anything()
    );
    expect(result.current.totalAR).toBe(1000000);
  });

  it('should execute allocation through v2 openitem run', async () => {
    const { result } = renderHook(() => useLedgerAllocations());

    await result.current.applyAllocations('AR', [
      {
        debit_ref: 'a0000000-0000-4000-8000-000000000001',
        credit_ref: 'a0000000-0000-4000-8000-000000000002',
        amount: 50000,
      },
    ]);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/engines/openitem/run',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
