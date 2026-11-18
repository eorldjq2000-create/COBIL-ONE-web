import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { v2List } from '@/lib/v2/client';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useSalesOrders } from '@/hooks/useSalesOrders';
import { mapV2SalesOrderStatus } from '@/hooks/sales-orders/salesOrderTypes';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2List: vi.fn(), v2Mutate: vi.fn() }));
vi.mock('@/hooks/v2/useV2Realtime', () => ({ useV2Realtime: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/firebase', () => ({ db: { _isDb: true } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({ _type: 'collection' })),
  query: vi.fn(() => ({ _type: 'query' })),
  orderBy: vi.fn(() => ({ _type: 'orderBy' })),
  limit: vi.fn(() => ({ _type: 'limit' })),
  onSnapshot: vi.fn(() => vi.fn()),
}));

describe('PGR98-SALESORDERS useSalesOrders v2 전환 검증', () => {
  const defaultSalesOrders = {
    rows: [{
      id: 'so-1', document_no: 'SO-0001', party_id: 'p1', order_date: '2026-11-18',
      delivery_due_date: '2026-11-30', currency_code: 'KRW', total_amount_krw: '132000',
      status: 'FULFILLED', row_version: 1,
    }],
  };
  const defaultParties = { rows: [{ id: 'p1', trade_name: '한빛상사' }] };

  beforeEach(() => {
    vi.clearAllMocks();
    (useAuth as any).mockReturnValue({ appUser: { company_code: 'COMP_1' }, currentViewBranchId: null });
    (v2List as any).mockImplementation((res: string) => {
      if (res === 'sales-orders') return Promise.resolve(defaultSalesOrders);
      if (res === 'parties') return Promise.resolve(defaultParties);
      return Promise.resolve({ rows: [] });
    });
  });

  afterEach(() => {
    setClientBranchScope('ALL');
  });

  it('S1: 첫 로드에 v2List 가 정확히 두 번(sales-orders, parties) 호출되고 onSnapshot 은 0번', async () => {
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(v2List).toHaveBeenCalledTimes(2);
    expect(v2List).toHaveBeenNthCalledWith(1, 'sales-orders', { limit: 50, offset: 0 }, { companyId: 'COMP_1' });
    expect(v2List).toHaveBeenNthCalledWith(2, 'parties', { limit: 100 }, { companyId: 'COMP_1' });
    expect(firestore.onSnapshot).toHaveBeenCalledTimes(0);
  });

  it('S2: salesOrders 와 clients 매핑 결과 검증', async () => {
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.salesOrders[0]).toEqual({
      id: 'so-1', order_number: 'SO-0001', client_id: 'p1', client_name: '한빛상사',
      estimate_id: null, estimate_number: null, total_amount: 132000,
      delivery_date: '2026-11-30', status: 'SHIPPED', created_at: '2026-11-18', memo: '',
    });
    expect(result.current.clients).toEqual([{ id: 'p1', client_name: '한빛상사' }]);
  });

  it('S3: mapV2SalesOrderStatus 표 검사', () => {
    expect(mapV2SalesOrderStatus('DRAFT')).toBe('PENDING');
    expect(mapV2SalesOrderStatus('APPROVED')).toBe('PENDING');
    expect(mapV2SalesOrderStatus('PARTIALLY_FULFILLED')).toBe('PENDING');
    expect(mapV2SalesOrderStatus('FULFILLED')).toBe('SHIPPED');
    expect(mapV2SalesOrderStatus('CANCELLED')).toBe('CANCELLED');
    expect(mapV2SalesOrderStatus(undefined)).toBe('PENDING');
  });

  it('S4: company_code 가 null 이면 v2List 0번 호출 및 loading false', async () => {
    (useAuth as any).mockReturnValue({ appUser: { company_code: null }, currentViewBranchId: null });
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(v2List).toHaveBeenCalledTimes(0);
  });

  it('S5: useV2Realtime 콜백 호출 시 sales-orders 재조회', async () => {
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(useV2Realtime).toHaveBeenCalledWith('COMP_1', ['sales_order'], expect.any(Function));
    const callback = (useV2Realtime as any).mock.calls[0][2];
    const callsBefore = (v2List as any).mock.calls.length;
    await act(async () => { await callback(); });
    expect((v2List as any).mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('S6: sales-orders 응답 50행이면 hasMore true 및 loadMore 호출 검증', async () => {
    const fiftyRows = Array.from({ length: 50 }, (_, i) => ({
      id: `so-${i + 1}`, document_no: `SO-${String(i + 1).padStart(4, '0')}`, party_id: 'p1',
      order_date: '2026-11-18', delivery_due_date: '2026-11-30', currency_code: 'KRW',
      total_amount_krw: '132000', status: 'FULFILLED', row_version: 1,
    }));
    (v2List as any).mockImplementation((resource: string, params?: any) => {
      if (resource === 'sales-orders') {
        return Promise.resolve({ rows: params?.offset === 50 ? [] : fiftyRows });
      }
      if (resource === 'parties') return Promise.resolve(defaultParties);
      return Promise.resolve({ rows: [] });
    });
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasMore).toBe(true);
    await act(async () => { await result.current.loadMore(); });
    const lastCall = (v2List as any).mock.calls[(v2List as any).mock.calls.length - 1];
    expect(lastCall).toEqual(['sales-orders', { limit: 50, offset: 50 }, { companyId: 'COMP_1' }]);
  });

  it('S7: 거래처 목록에 없는 party_id 행은 client_name 이 빈 문자열', async () => {
    (v2List as any).mockImplementation((resource: string) => {
      if (resource === 'sales-orders') {
        return Promise.resolve({
          rows: [{ id: 'so-orphan', document_no: 'SO-9999', party_id: 'unknown-party', order_date: '2026-11-18', delivery_due_date: '', currency_code: 'KRW', total_amount_krw: '0', status: 'DRAFT' }],
        });
      }
      if (resource === 'parties') return Promise.resolve(defaultParties);
      return Promise.resolve({ rows: [] });
    });
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.salesOrders[0].client_name).toBe('');
  });

  it('S8: 지점 범위 설정 시에도 v2List 인자는 S1 과 동일', async () => {
    setClientBranchScope(['BR_1', '공통']);
    const { result } = renderHook(() => useSalesOrders());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(v2List).toHaveBeenCalledTimes(2);
    expect(v2List).toHaveBeenNthCalledWith(1, 'sales-orders', { limit: 50, offset: 0 }, { companyId: 'COMP_1' });
    expect(v2List).toHaveBeenNthCalledWith(2, 'parties', { limit: 100 }, { companyId: 'COMP_1' });
  });
});
