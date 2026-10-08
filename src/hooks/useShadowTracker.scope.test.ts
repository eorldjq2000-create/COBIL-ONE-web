import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useShadowTracker } from './useShadowTracker';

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

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/lib/excel/excelEngine', () => ({
  loadExcelJsEngine: vi.fn(),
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

describe('useShadowTracker.scope - 생산 지점 스코프 실시간 구독 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('useShadowTracker off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const prodCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.ref?.paths?.includes('ProductionOrders');
    });

    expect(prodCall).toBeDefined();
    const prodQ = prodCall[0];
    const hasBranchWhere = prodQ.constraints.some(
      (c: any) => c.field === 'branch_uid'
    );
    expect(hasBranchWhere).toBe(false);
  });

  it("useShadowTracker on (['BR_1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가", () => {
    setClientBranchScope(['BR_1', '공통']);
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const prodCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.constraints?.some(
        (c: any) => c.field === 'branch_uid' && c.op === 'in'
      );
    });

    expect(prodCall).toBeDefined();
    const prodQ = prodCall[0];
    const branchConstraint = prodQ.constraints.find(
      (c: any) => c.field === 'branch_uid'
    );
    expect(branchConstraint.val).toEqual(['BR_1', '공통']);
  });
});
