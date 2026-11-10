// @vitest-environment jsdom
import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from './fixtures';
import { usePurchaseOrderFormLogic } from '@/components/SCM/purchase-order/usePurchaseOrderFormLogic';
import { useSalesOrderActions } from '@/hooks/sales/useSalesOrderActions';

let mockAppUser = {
  uid: 'user-001', company_code: 'COMP_TEST', company_id: 'COMP_TEST',
  user_name: '기안자', rank: '사원', branch: '본사', role: 'member',
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: mockAppUser }),
  RankWeight: { 사원: 10, 대리: 20, 과장: 30, 차장: 40, 부장: 50, 대표: 100 },
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

describe('PGR38-ID3: Idempotency Key & Dependency Protection', () => {
  let restoreAuth: () => void;
  let fetchCalls: { url: string; options: any }[] = [];

  const getHeader = (options: any, name: string) => {
    const h = options?.headers;
    if (!h) return undefined;
    return typeof h.get === 'function' ? h.get(name) : h[name];
  };

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchCalls = [];
    mockAppUser = {
      uid: 'user-001', company_code: 'COMP_TEST', company_id: 'COMP_TEST',
      user_name: '기안자', rank: '사원', branch: '본사', role: 'member',
    };
  });
  afterEach(() => { restoreAuth?.(); });

  it('usePurchaseOrderFormLogic: (a) 실패 후 재시도 시 Idempotency-Key 유지, (b) 성공 후 새 키, (c) 키 비어있지 않음', async () => {
    let returnSuccess = false;
    const fetchMock = vi.fn(async (url: string, options: any = {}) => {
      fetchCalls.push({ url, options });
      if (url.includes('/api/v2/hr/employees')) return new Response(JSON.stringify({ rows: [] }), { status: 200 });
      if (url.includes('/api/v2/d/purchase-orders')) {
        if (!returnSuccess) return new Response(JSON.stringify({ error: 'Server error' }), { status: 500 });
        return new Response(JSON.stringify({ header: { id: 'po-1' }, lines: [] }), { status: 201 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      usePurchaseOrderFormLogic({ suppliers: [{ id: 'sup-1', client_name: '테스트' } as any], onClose: vi.fn() })
    );

    // 1st submit - fails
    returnSuccess = false;
    await act(async () => { await result.current.handleSubmit({ preventDefault: () => {} } as any); });
    const poCalls1 = fetchCalls.filter((c) => c.url.includes('/api/v2/d/purchase-orders'));
    expect(poCalls1.length).toBe(1);
    const key1 = getHeader(poCalls1[0].options, 'Idempotency-Key');

    // (c) 키 값이 비어 있지 않다
    expect(key1).toBeTruthy();
    expect(typeof key1).toBe('string');
    expect(key1.length).toBeGreaterThan(0);

    // 2nd submit (retry) - succeeds
    returnSuccess = true;
    await act(async () => { await result.current.handleSubmit({ preventDefault: () => {} } as any); });
    const poCalls2 = fetchCalls.filter((c) => c.url.includes('/api/v2/d/purchase-orders'));
    expect(poCalls2.length).toBe(2);
    const key2 = getHeader(poCalls2[1].options, 'Idempotency-Key');

    // (a) 첫 호출이 실패한 뒤 다시 누르면 두 요청의 Idempotency-Key 가 같다
    expect(key2).toBe(key1);

    // 3rd submit after success
    await act(async () => { await result.current.handleSubmit({ preventDefault: () => {} } as any); });
    const poCalls3 = fetchCalls.filter((c) => c.url.includes('/api/v2/d/purchase-orders'));
    expect(poCalls3.length).toBe(3);
    const key3 = getHeader(poCalls3[2].options, 'Idempotency-Key');

    // (b) 성공한 뒤 같은 작업을 다시 하면 키가 다르다
    expect(key3).toBeTruthy();
    expect(key3).not.toBe(key2);
  });

  it('useSalesOrderActions: (a) 실패 후 재시도 시 Idempotency-Key 유지, (b) 성공 후 새 키', async () => {
    let shouldFail = true;
    const fetchMock = vi.fn(async (url: string, options: any = {}) => {
      fetchCalls.push({ url, options });
      if (shouldFail) return new Response(JSON.stringify({ error: 'Order error' }), { status: 500 });
      return new Response(JSON.stringify({ success: true, id: 'so-1' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useSalesOrderActions({
        apiFetch: fetchMock, appUser: mockAppUser,
        form: { client: 'cli-1', title: '주문A', amount: '5000' },
        loadSalesOrders: vi.fn(), setForm: vi.fn(), setIsSubmitting: vi.fn(), setShowForm: vi.fn(),
      })
    );

    // 1st call fails
    shouldFail = true;
    await act(async () => { await result.current.handleCreateSalesOrder({ preventDefault: () => {} } as any); });
    const soCalls1 = fetchCalls.filter((c) => c.url.includes('/api/v2/sales-orders'));
    expect(soCalls1.length).toBe(1);
    const key1 = getHeader(soCalls1[0].options, 'Idempotency-Key');
    expect(key1).toBeTruthy();

    // 2nd call (retry) succeeds
    shouldFail = false;
    await act(async () => { await result.current.handleCreateSalesOrder({ preventDefault: () => {} } as any); });
    const soCalls2 = fetchCalls.filter((c) => c.url.includes('/api/v2/sales-orders'));
    expect(soCalls2.length).toBe(2);
    const key2 = getHeader(soCalls2[1].options, 'Idempotency-Key');

    // (a) 실패 후 재시도 시 키 일치
    expect(key2).toBe(key1);

    // 3rd call after success
    await act(async () => { await result.current.handleCreateSalesOrder({ preventDefault: () => {} } as any); });
    const soCalls3 = fetchCalls.filter((c) => c.url.includes('/api/v2/sales-orders'));
    expect(soCalls3.length).toBe(3);
    const key3 = getHeader(soCalls3[2].options, 'Idempotency-Key');

    // (b) 성공 후 새 작업 시 키 변경
    expect(key3).not.toBe(key2);
  });

  it('usePurchaseOrderFormLogic: (d) 같은 props(appUser)로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다', async () => {
    let staffFetchCount = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/v2/hr/employees')) {
        staffFetchCount++;
        return new Response(JSON.stringify({ rows: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = renderHook(() =>
      usePurchaseOrderFormLogic({
        suppliers: [{ id: 'sup-1', client_name: '테스트' } as any],
        onClose: vi.fn(),
      })
    );

    await waitFor(() => { expect(staffFetchCount).toBe(1); });

    // 동일한 내용의 새로운 객체 참조로 리렌더
    mockAppUser = { ...mockAppUser };
    await act(async () => { rerender(); });

    // 의존성이 [appUser] 객체 통째로 되어 있으면 2로 증가하여 실패함
    expect(staffFetchCount).toBe(1);
  });
});
