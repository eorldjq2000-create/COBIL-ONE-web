import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useSidebarWarehouse } from './useSidebarWarehouse';

let capturedState: any[] = [];
const mockSetLists = vi.fn((val) => {
  capturedState = typeof val === 'function' ? val(capturedState) : val;
});

vi.mock('react', () => ({
  useState: vi.fn(() => [[], mockSetLists]),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
  useMemo: vi.fn((fn: () => any) => fn()),
}));

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('@/contexts/OfflineSyncQueueContext', () => ({
  useOfflineSyncQueueContext: () => ({ pendingQueue: [] }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ setQueryData: vi.fn() }),
}));

vi.mock('./useWarehouseMutations', () => ({
  useWarehouseMutations: () => ({
    handleAddList: vi.fn(),
    handleSaveListName: vi.fn(),
    handleDeleteList: vi.fn(),
  }),
  ListSchema: {},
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
    orderBy: vi.fn((field: string, dir: string) => ({
      _type: 'orderBy',
      field,
      dir,
    })),
    limit: vi.fn((n: number) => ({
      _type: 'limit',
      n,
    })),
    onSnapshot: vi.fn(),
  };
});

describe('useSidebarWarehouse.scope - 지점 스코프 창고 목록 구독 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
    capturedState = [];
  });

  it('useSidebarWarehouse off (ALL): onSnapshot 1회 원 쿼리 및 이름/지점 필터 유지', () => {
    setClientBranchScope('ALL');
    let snapshotCallback: ((snap: any) => void) | null = null;
    (firestore.onSnapshot as any).mockImplementation((q: any, cb: any) => {
      snapshotCallback = cb;
      return vi.fn();
    });

    const appUser = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    useSidebarWarehouse(appUser, '지점1');

    // 쿼리 확인: branch_uid in 없음
    const calls = (firestore.onSnapshot as any).mock.calls;
    expect(calls.length).toBe(1);
    const q = calls[0][0];
    const hasBranchWhere = q.constraints?.some((c: any) => c.field === 'branch_uid');
    expect(hasBranchWhere).toBe(false);

    // 스냅샷 콜백 시뮬레이션: 지점1과 타지점 문서 전달
    if (snapshotCallback) {
      (snapshotCallback as any)({
        docs: [
          { id: 'wh-1', data: () => ({ list_name: '창고1', branch_id: '지점1' }) },
          { id: 'wh-2', data: () => ({ list_name: '창고2', branch_id: '타지점' }) },
        ],
      });
    }

    // ALL 상태이므로 사후 필터가 적용되어 지점1만 남음
    expect(mockSetLists).toHaveBeenCalled();
    const result = mockSetLists.mock.calls[0][0];
    expect(result.length).toBe(1);
    expect(result[0].list_id).toBe('wh-1');
  });

  it('useSidebarWarehouse on (["B1", "공통"]): subscribeScoped 로 branch_uid in 절 추가 및 이름 필터 우회', () => {
    setClientBranchScope(['B1', '공통']);
    let snapshotCallback: ((snap: any) => void) | null = null;
    (firestore.onSnapshot as any).mockImplementation((q: any, cb: any) => {
      snapshotCallback = cb;
      return vi.fn();
    });

    const appUser = {
      role: 'staff',
      rank: '사원',
      branch: '지점1',
      company_code: 'COMP_1',
      custom_permissions: { allowedBranches: ['지점1'] },
    };

    useSidebarWarehouse(appUser, '지점1');

    // 쿼리 확인: subscribeScoped에 의해 branch_uid in ['B1', '공통'] 조건 추가됨
    const calls = (firestore.onSnapshot as any).mock.calls;
    expect(calls.length).toBe(1);
    const q = calls[0][0];
    const branchWhere = q.constraints?.find(
      (c: any) => c.field === 'branch_uid' && c.op === 'in'
    );
    expect(branchWhere).toBeDefined();
    expect(branchWhere.val).toEqual(['B1', '공통']);

    // 스냅샷 콜백 시뮬레이션: DB에서 이미 지점 스코프된 2개 문서 반환
    if (snapshotCallback) {
      (snapshotCallback as any)({
        docs: [
          { id: 'wh-1', data: () => ({ list_name: '창고1', branch_id: 'B1' }) },
          { id: 'wh-2', data: () => ({ list_name: '창고2', branch_id: '공통' }) },
        ],
      });
    }

    // 지점 격리 ON(scope !== 'ALL') 상태이므로 사후 필터 우회하여 2개 모두 보존
    expect(mockSetLists).toHaveBeenCalled();
    const result = mockSetLists.mock.calls[0][0];
    expect(result.length).toBe(2);
  });
});
