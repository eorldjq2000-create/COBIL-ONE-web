// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useClientLedger } from '@/hooks/finance/useClientLedger';
import { useLedgerAllocations } from '@/hooks/finance/useLedgerAllocations';
import { useMonthLock } from '@/hooks/finance/useMonthLock';

const { v2Fetch } = vi.hoisted(() => ({ v2Fetch: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2Fetch }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { company_code: 'COMP-A' },
  }),
}));

const globalFetch = vi.fn(() => {
  throw new Error('global fetch should not be called');
});

describe('PGR59-FIN: 재무 훅 v2Fetch 전환 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = globalFetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('H1 요약 v2: openitem/balances 와 r/parties 가 v2Fetch 로 호출되고 요약 생성', async () => {
    v2Fetch.mockImplementation(async (path: string) => {
      if (path.includes('/api/v2/engines/openitem/balances')) {
        return { rows: [{ party_id: 'p1', balance_krw: '50000' }] };
      }
      if (path.includes('/api/v2/r/parties')) {
        return { rows: [{ id: 'p1', legal_name: '가나상사' }] };
      }
      return { rows: [] };
    });

    const { result } = renderHook(() => useClientLedger());

    await waitFor(() => {
      expect(result.current.loadingSummaries).toBe(false);
      expect(result.current.summaries.length).toBeGreaterThan(0);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/engines/openitem/balances?ledger_side=AR',
      expect.objectContaining({ companyId: 'COMP-A' })
    );
    expect(result.current.summaries[0]).toEqual(
      expect.objectContaining({
        client_id: 'p1',
        name: '가나상사',
        net_balance: 50000,
      })
    );
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H2 요약 실패: balances reject 시 빈 배열 반환하고 옛 경로로 넘어가지 않음', async () => {
    v2Fetch.mockImplementation(async (path: string) => {
      if (path.includes('/api/v2/engines/openitem/balances')) {
        throw new Error('v2 balances error');
      }
      return { rows: [] };
    });

    const { result } = renderHook(() => useClientLedger());

    await waitFor(() => {
      expect(result.current.loadingSummaries).toBe(false);
    });

    expect(result.current.summaries).toEqual([]);
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H3 거래처 등록: addCounterparty 가 v2Fetch POST 로 호출되고 reject 시 그대로 reject', async () => {
    v2Fetch.mockResolvedValue({ id: 'p-new', item: { id: 'p-new' } });

    const { result } = renderHook(() => useClientLedger());

    await act(async () => {
      await result.current.addCounterparty({ client_name: '다라' });
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/r/parties',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"legal_name":"다라"'),
      })
    );
    expect(globalFetch).toHaveBeenCalledTimes(0);

    v2Fetch.mockRejectedValueOnce(new Error('v2 party error'));
    await expect(result.current.addCounterparty({ client_name: '마바' })).rejects.toThrow();
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H4 월 마감 조회: useMonthLock(2026-10) 이 v2Fetch 로 조회', async () => {
    v2Fetch.mockResolvedValueOnce({
      month: '2026-10',
      locked: true,
      locked_at: '2026-11-01T00:00:00Z',
      locked_by: 'm1',
    });

    const { result } = renderHook(() => useMonthLock('2026-10'));

    await waitFor(() => {
      expect(result.current.lockStatus?.locked).toBe(true);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/finance/month-locks?month=2026-10',
      expect.objectContaining({ companyId: 'COMP-A' })
    );
    expect(result.current.lockStatus?.locked).toBe(true);
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H5 월 마감 변경: setMonthLock(2026-10, false) 가 v2Fetch POST 로 호출', async () => {
    v2Fetch.mockResolvedValue({ month: '2026-10', locked: false });

    const { result } = renderHook(() => useMonthLock('2026-10'));

    await act(async () => {
      await result.current.setMonthLock('2026-10', false);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/finance/month-locks',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ month: '2026-10', locked: false }),
        companyId: 'COMP-A',
      })
    );
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H6 반제 실행: applyAllocations 가 v2Fetch openitem/run 으로 호출', async () => {
    v2Fetch.mockResolvedValue({ success: true, count: 1 });

    const { result } = renderHook(() => useLedgerAllocations());

    await act(async () => {
      await result.current.applyAllocations([
        { debit_journal_line_id: 'd1', credit_journal_line_id: 'c1', amount: 50000 },
      ]);
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      '/api/v2/engines/openitem/run',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': expect.any(String),
        }),
      })
    );
    const callInit = v2Fetch.mock.calls.find(c => c[0] === '/api/v2/engines/openitem/run')?.[1];
    expect(JSON.parse(callInit.body).allocations[0].amount_krw).toBe('50000');
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });

  it('H7 연령: fetchAging 이 v2Fetch openitem/aging 경로로 호출', async () => {
    v2Fetch.mockResolvedValue({ rows: [] });

    const { result } = renderHook(() => useLedgerAllocations());

    await act(async () => {
      await result.current.fetchAging('AR');
    });

    expect(v2Fetch).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/v2\/engines\/openitem\/aging\?ledger_side=AR/),
      expect.anything()
    );
    expect(globalFetch).toHaveBeenCalledTimes(0);
  });
});
