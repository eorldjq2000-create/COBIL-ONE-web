// @vitest-environment jsdom
import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useGeneralLedger } from '@/components/finance/ledger/useGeneralLedger';
import { useJournalApi } from '@/hooks/finance/journal/useJournalApi';
import { useYearClose } from '@/components/finance/yearClose/useYearClose';

const mockAuthValue = {
  currentUser: {
    getIdToken: vi.fn().mockResolvedValue('test-token'),
  },
  appUser: {
    company_code: 'test-company',
    role: 'admin',
  },
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthValue,
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (s: string) => s,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(),
    dismiss: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

describe('F-U1: 원장 & 전표 & 결산 v2 전환 검증', () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const companyId = headers.get('x-company-id');

    if (!companyId || companyId !== 'test-company') {
      return new Response(JSON.stringify({ error: 'MISSING_COMPANY_ID' }), { status: 400 });
    }

    if (url.includes('/api/v2/ledger/general-ledger') && method === 'GET') {
      return new Response(JSON.stringify({
        account_id: 'a0000000-0000-0000-0000-000000000001',
        code: '101',
        name: '현금',
        normal_side: 'DEBIT',
        from: '2026-01-01',
        to: '2026-12-31',
        opening_balance: '1000',
        rows: [],
        closing_balance: '1000',
        next_cursor: null,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (url === '/api/v2/journal-entries') {
      if (method === 'GET') {
        return new Response(JSON.stringify({
          items: [],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (method === 'POST') {
        return new Response(JSON.stringify({
          id: 'j0000000-0000-0000-0000-000000000001',
          status: 'DRAFT',
          row_version: '1',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }

    if (url === '/api/v2/finance/periods' && method === 'POST') {
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      if (bodyStr.includes('"action":"CLOSE"')) {
        return new Response(JSON.stringify({
          success: true,
          action: 'CLOSE',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (bodyStr.includes('"action":"CHECK"')) {
        return new Response(JSON.stringify({
          status: 'OPEN',
          periodId: 'b0000000-0000-0000-0000-000000000001',
          rowVersion: '1',
          preview: { carryforwardBalances: [] },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'INVALID_ACTION' }), { status: 400 });
    }

    return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 400 });
  });

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should fetch general ledger from v2 endpoint', async () => {
    const { result } = renderHook(() =>
      useGeneralLedger('test-company', '2026-01-01', '2026-12-31', false, '101')
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/ledger/general-ledger'),
      expect.anything()
    );
  });

  it('should post new journal entry to /api/v2/journal-entries', async () => {
    const apiFetch = async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set('x-company-id', 'test-company');
      return fetch(url, { ...init, headers });
    };

    const { result } = renderHook(() =>
      useJournalApi({ company_code: 'test-company', apiFetch })
    );

    await act(async () => {
      await result.current.uploadJournalEntries([
        {
          header: { posting_date: '2026-01-15', description: '테스트 전표' },
          lines: [
            { account_id: 'a0000000-0000-0000-0000-000000000001', base_debit_amount: '1000', base_credit_amount: '0' },
            { account_id: 'a0000000-0000-0000-0000-000000000002', base_debit_amount: '0', base_credit_amount: '1000' },
          ],
        },
      ]);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/journal-entries',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('should execute year-close via /api/v2/finance/periods with action CLOSE', async () => {
    const { result } = renderHook(() => useYearClose(2026));

    await act(async () => {
      await result.current.handleExecuteClose();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/finance/periods',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"CLOSE"'),
      })
    );
  });
});
