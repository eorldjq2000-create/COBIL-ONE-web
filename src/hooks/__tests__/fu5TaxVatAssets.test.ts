// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, renderHook, waitFor, cleanup } from '@testing-library/react';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { useTaxFinance } from '@/hooks/useTaxFinance';
import { useFixedAssets } from '@/app/[lang]/finance/fixed-assets/components/useFixedAssets';
import AnalyticsChartContent from '@/components/finance/AnalyticsChartContent';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: '11111111-1111-4111-8111-111111111111', role: 'ADMIN' },
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  query: vi.fn(),
  limit: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  doc: vi.fn(),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  orderBy: vi.fn(),
  where: vi.fn(),
  collectionGroup: vi.fn(),
}));

vi.mock('@/hooks/tax-finance/useApiConfigState', () => ({
  useApiConfigState: () => ({ isPopbillEnabled: false, isCodefCardEnabled: false }),
}));
vi.mock('@/hooks/tax-finance/useTaxSubscriptions', () => ({
  useTaxSubscriptions: () => ({ taxInvoices: [], cardLogs: [], loading: false }),
}));
vi.mock('@/hooks/tax-finance/useTaxProviderStatus', () => ({
  useTaxProviderStatus: () => ({ configured: false }),
}));

describe('F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트', () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const companyId = headers.get('x-company-id');

    if (url === '/api/v2/finance/tax-invoices' && method === 'POST') {
      if (!companyId) return new Response(JSON.stringify({ error: 'COMPANY_ID_REQUIRED' }), { status: 400 });
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      if (body.action !== 'SAVE') return new Response(JSON.stringify({ error: 'INVALID_ACTION' }), { status: 400 });
      return new Response(JSON.stringify({ ok: true, id: 'inv-1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.startsWith('/api/v2/r/fixed-assets') && method === 'GET') {
      return new Response(JSON.stringify({ rows: [{ id: 'asset-1' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (url === '/api/v2/engines/depreciation/run' && method === 'POST') {
      if (!companyId) return new Response(JSON.stringify({ error: 'COMPANY_ID_REQUIRED' }), { status: 400 });
      return new Response(JSON.stringify({ processed: 1, remaining: 0, skipped: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.startsWith('/api/v2/analytics/abc') && method === 'GET') {
      if (!companyId) return new Response(JSON.stringify({ error: 'COMPANY_ID_REQUIRED' }), { status: 400 });
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'TEST_REQUEST_MISMATCH', url, method }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  });

  let restore: () => void;

  beforeEach(() => {
    restore = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    restore?.();
    vi.unstubAllGlobals();
  });

  it('should register tax invoice via /api/v2/finance/tax-invoices', async () => {
    const { result } = renderHook(() => useTaxFinance());
    act(() => {
      result.current.setClient('거래처A');
      result.current.setSupplyAmount(100000);
    });
    await act(async () => {
      await result.current.handleCreateTaxInvoice({ preventDefault: () => {} } as any);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/finance/tax-invoices',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"SAVE"'),
      })
    );
  });

  it('should run depreciation through /api/v2/engines/depreciation/run', async () => {
    const { result } = renderHook(() => useFixedAssets());
    await waitFor(() => {
      expect(result.current.assets.length).toBeGreaterThan(0);
    });
    await act(async () => {
      await result.current.runDepreciation('2026-11');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/engines/depreciation/run',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('should fetch ABC analytics from /api/v2/analytics/abc', async () => {
    const { unmount } = render(React.createElement(AnalyticsChartContent));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v2/analytics/abc',
        expect.anything()
      );
    });
    unmount();
  });
});
