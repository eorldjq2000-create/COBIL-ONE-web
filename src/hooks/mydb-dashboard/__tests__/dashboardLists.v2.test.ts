// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { useDashboardLists } from '../useDashboardLists';
import { useDashboardInventorySignals } from '../useDashboardInventorySignals';

describe('dashboard v2 resources', () => {
  const mockFetch = vi.fn();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    mockFetch.mockReset().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = (init?.method || 'GET').toUpperCase();

      if (companyId !== 'COMP_A') {
        return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 403 });
      }

      if (url === '/api/v2/r/warehouses' && method === 'GET') {
        return new Response(JSON.stringify({
          rows: [
            { id: 'wh-1', name: '중앙물류센터', code: 'WH01', branch_id: '본사' },
            { id: 'wh-2', name: '남부물류센터', code: 'WH02', branch_id: '부산' },
          ],
          offset: 0,
          limit: 50,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      if (url === '/api/v2/r/stock-balances' && method === 'GET') {
        return new Response(JSON.stringify({
          rows: [
            { id: 'sb-1', item_id: 'item-1', warehouse_id: 'wh-1', on_hand: 10, reserved: 0 },
            { id: 'sb-2', item_id: 'item-2', warehouse_id: 'wh-1', on_hand: 2, reserved: 0 },
          ],
          offset: 0,
          limit: 50,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      if (url === '/api/v2/r/items' && method === 'GET') {
        return new Response(JSON.stringify({
          rows: [
            { id: 'item-1', name: '사무용품 A', sku: 'SKU-001', base_uom_id: '개', safety_stock_qty: 5 },
            { id: 'item-2', name: '소모품 B', sku: 'SKU-002', base_uom_id: '박스', safety_stock_qty: 10 },
          ],
          offset: 0,
          limit: 50,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should load warehouses from /api/v2/r/warehouses and items from /api/v2/r/stock-balances', async () => {
    const appUser: any = { company_code: 'COMP_A', rank: '대표', role: 'master' };
    const { result: listsResult } = renderHook(() =>
      useDashboardLists({ appUser, currentViewBranchId: null, isDemoMode: false })
    );

    const { result: signalsResult } = renderHook(() =>
      useDashboardInventorySignals({
        appUser,
        lists: [{ list_id: 'wh-1', list_name: '중앙물류센터', branch_id: '본사' }],
        isDemoMode: false,
      })
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/warehouses', expect.anything());
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/stock-balances', expect.anything());
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/items', expect.anything());
    });

    expect(listsResult.current.lists.length).toBeGreaterThan(0);
    expect(signalsResult.current.allItems.length).toBeGreaterThan(0);
  });
});
