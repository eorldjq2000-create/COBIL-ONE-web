import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useAlarmCenter } from './useAlarmCenter';

vi.mock('react', () => ({
  useState: vi.fn((init) => [init, vi.fn()]),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
}));

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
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
    onSnapshot: vi.fn(() => vi.fn()),
  };
});

describe('useAlarmCenter.scope - 지점 스코프 알림센터 구독 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('useAlarmCenter off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: {
        role: 'master',
        company_code: 'COMP_1',
      },
    });

    useAlarmCenter();

    // Inventory_Transactions 쿼리 찾기
    const calls = (firestore.onSnapshot as any).mock.calls;
    const inventoryCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.ref?.paths?.includes('Inventory_Transactions');
    });

    expect(inventoryCall).toBeDefined();
    const inventoryQ = inventoryCall[0];
    const hasBranchWhere = inventoryQ.constraints.some(
      (c: any) => c.field === 'branch_uid'
    );
    expect(hasBranchWhere).toBe(false);
  });

  it("useAlarmCenter on (['B1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가", () => {
    setClientBranchScope(['B1', '공통']);
    (useAuth as any).mockReturnValue({
      appUser: {
        role: 'staff',
        rank: '부장',
        company_code: 'COMP_1',
      },
    });

    useAlarmCenter();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const inventoryCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.constraints?.some(
        (c: any) => c.field === 'branch_uid' && c.op === 'in'
      );
    });

    expect(inventoryCall).toBeDefined();
    const inventoryQ = inventoryCall[0];
    const branchConstraint = inventoryQ.constraints.find(
      (c: any) => c.field === 'branch_uid'
    );
    expect(branchConstraint.val).toEqual(['B1', '공통']);
  });

  it('알림 열람 권한 없는 일반 사원은 쿼리 실행 0회', () => {
    (useAuth as any).mockReturnValue({
      appUser: {
        role: 'staff',
        rank: '사원',
        company_code: 'COMP_1',
      },
    });

    useAlarmCenter();
    expect(firestore.onSnapshot).not.toHaveBeenCalled();
  });
});
