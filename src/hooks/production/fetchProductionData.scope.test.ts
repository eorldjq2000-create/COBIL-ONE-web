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

function getAllConstraints(q: any): any[] {
  const result: any[] = [];
  let cur = q;
  while (cur) {
    if (Array.isArray(cur.constraints)) {
      result.push(...cur.constraints);
    }
    cur = cur.ref;
  }
  return result;
}

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('firebase/firestore', () => {
  return {
    collection: vi.fn((db: any, ...paths: string[]) => ({
      _type: 'collection',
      paths,
    })),
    query: vi.fn((ref: any, ...constraints: any[]) => ({
      _type: 'query',
      ref,
      constraints: [...(ref?.constraints || []), ...constraints],
    })),
    where: vi.fn((field: string, op: string, val: any) => ({
      _type: 'where',
      field,
      op,
      val,
    })),
    getDocs: vi.fn(async (q: any) => {
      const paths = getPaths(q);
      if (paths.includes('Inventory_Lists')) {
        return {
          docs: [
            { id: 'wh-1', data: () => ({ list_name: '창고1', branch_id: '지점1' }) },
            { id: 'wh-2', data: () => ({ list_name: '창고2', branch_id: '지점2' }) },
          ],
        };
      }
      if (paths.includes('BOM')) {
        return { docs: [] };
      }
      if (paths.includes('ProductionOrders')) {
        return {
          docs: [
            {
              id: 'po-1',
              data: () => ({
                order_name: '주문1',
                warehouse_id: 'wh-1',
                created_at: { toMillis: () => 1000 },
              }),
            },
            {
              id: 'po-2',
              data: () => ({
                order_name: '주문2',
                warehouse_id: 'wh-2',
                created_at: { toMillis: () => 2000 },
              }),
            },
          ],
        };
      }
      return { docs: [] };
    }),
  };
});

describe('fetchProductionData.scope - 생산데이터 지점 스코프 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('fetchProductionData off (ALL): 원 쿼리 및 사후 필터 적용', async () => {
    setClientBranchScope('ALL');

    const appUser: any = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    const result = await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
    });

    // 쿼리 확인: branch_uid in 제약 없음
    const getDocsCalls = (firestore.getDocs as any).mock.calls;
    expect(getDocsCalls.length).toBeGreaterThan(0);
    getDocsCalls.forEach(([q]: [any]) => {
      const constraints = getAllConstraints(q);
      const hasBranchWhere = constraints.some((c: any) => c.field === 'branch_uid');
      expect(hasBranchWhere).toBe(false);
    });

    // 사후 필터 적용되어 지점1 창고만 남음
    expect(result?.warehouses.length).toBe(1);
    expect(result?.warehouses[0].id).toBe('wh-1');
    // 주문도 지점1 창고 주문만 남음
    expect(result?.orders.length).toBe(1);
    expect(result?.orders[0].id).toBe('po-1');
  });

  it('fetchProductionData on (["B1", "공통"]): getScopedDocs 로 branch_uid in 절 추가 및 이름 필터 우회', async () => {
    setClientBranchScope(['B1', '공통']);

    const appUser: any = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    const result = await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
    });

    // 쿼리 확인: 모든 쿼리에 branch_uid in ['B1', '공통'] 이 추가됨
    const getDocsCalls = (firestore.getDocs as any).mock.calls;
    expect(getDocsCalls.length).toBeGreaterThan(0);
    getDocsCalls.forEach(([q]: [any]) => {
      const constraints = getAllConstraints(q);
      const branchWhere = constraints.find(
        (c: any) => c.field === 'branch_uid' && c.op === 'in'
      );
      expect(branchWhere).toBeDefined();
      expect(branchWhere.val).toEqual(['B1', '공통']);
    });

    // 지점 격리 ON 시 사후 필터 건너뜀 -> DB가 이미 필터링했으므로 결과 2개 모두 유지
    expect(result?.warehouses.length).toBe(2);
    expect(result?.orders.length).toBe(2);
  });
});
