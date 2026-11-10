import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { fetchProductionData } from './fetchProductionData';

function getPaths(q: any): string[] {
  let cur = q;
  while (cur) {
    if (cur.paths) return cur.paths;
    cur = cur.ref;
  }
  return [];
}

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((db: any, ...paths: string[]) => ({ _type: 'collection', paths })),
  query: vi.fn((ref: any, ...constraints: any[]) => ({ _type: 'query', ref, constraints: [...(ref?.constraints || []), ...constraints] })),
  where: vi.fn((field: string, op: string, val: any) => ({ _type: 'where', field, op, val })),
  getDocs: vi.fn(async (q: any) => {
    const paths = getPaths(q);
    if (paths.includes('Inventory_Lists')) {
      return { docs: [{ id: 'wh-1', data: () => ({ list_name: '창고1', branch_id: '지점1' }) }, { id: 'wh-2', data: () => ({ list_name: '창고2', branch_id: '지점2' }) }] };
    }
    if (paths.includes('BOM')) return { docs: [] };
    if (paths.includes('ProductionOrders')) {
      return {
        docs: [
          { id: 'po-1', data: () => ({ order_name: '주문1', warehouse_id: 'wh-1', created_at: { toMillis: () => 1000 } }) },
          { id: 'po-2', data: () => ({ order_name: '주문2', warehouse_id: 'wh-2', created_at: { toMillis: () => 2000 } }) },
        ],
      };
    }
    return { docs: [] };
  }),
}));

function createMockFetch(overrides?: { warehouses?: any[]; boms?: any[]; orders?: any[]; summary?: any; fail?: boolean }) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (overrides?.fail) return { ok: false, status: 500, json: async () => ({}) } as Response;
    if (url.startsWith('/api/v2/r/warehouses')) {
      const rows = overrides?.warehouses ?? [{ id: 'wh-1', name: '창고1', branch_id: '지점1' }, { id: 'wh-2', name: '창고2', branch_id: '지점2' }];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/r/boms')) {
      const rows = overrides?.boms ?? [];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/r/production-orders')) {
      const rows = overrides?.orders ?? [{ id: 'po-1', warehouse_id: 'wh-1' }, { id: 'po-2', warehouse_id: 'wh-2' }];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/production/overview')) {
      const summary = overrides?.summary ?? { total: 10 };
      return { ok: true, json: async () => ({ summary }) } as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  });
}

describe('fetchProductionData.filter - 생산데이터 필터 및 예외 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('ALL 범위·일반 사원: 허용 지점 창고와 그 창고 주문만 남는다', async () => {
    setClientBranchScope('ALL');

    const appUser: any = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    const mockFetch = createMockFetch();
    const result = await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetch,
    });

    expect(result?.warehouses.length).toBe(1);
    expect(result?.warehouses[0].id).toBe('wh-1');
    expect(result?.orders.length).toBe(1);
    expect(result?.orders[0].id).toBe('po-1');
  });

  it("범위 ['B1','공통']: 후처리를 건너뛴다", async () => {
    setClientBranchScope(['B1', '공통']);

    const appUser: any = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    const mockFetch = createMockFetch();
    const result = await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetch,
    });

    expect(result?.warehouses.length).toBe(2);
    expect(result?.orders.length).toBe(2);
    mockFetch.mock.calls.forEach(([url]) => {
      expect(url).not.toContain('branch_uid');
    });
  });

  it('응답 실패는 빈 결과', async () => {
    const mockFetchFail = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) } as Response));
    const resultFail = await fetchProductionData({
      appUser: { role: 'staff', company_code: 'COMP_1' } as any,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetchFail,
    });
    expect(resultFail?.warehouses).toEqual([]);
    expect(resultFail?.boms).toEqual([]);
    expect(resultFail?.orders).toEqual([]);
    expect(resultFail?.snapshotData).toBeNull();

    const mockFetchReject = vi.fn(async () => { throw new Error('network down'); });
    const resultReject = await fetchProductionData({
      appUser: { role: 'staff', company_code: 'COMP_1' } as any,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetchReject,
    });
    expect(resultReject?.warehouses).toEqual([]);
    expect(resultReject?.boms).toEqual([]);
    expect(resultReject?.orders).toEqual([]);
    expect(resultReject?.snapshotData).toBeNull();
  });
});
