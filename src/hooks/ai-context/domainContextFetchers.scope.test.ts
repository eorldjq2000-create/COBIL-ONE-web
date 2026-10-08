import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { fetchApprovalsContext } from './domainContextFetchers';

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('@/lib/planLimits', () => ({
  getPlanLimits: vi.fn(() => ({})),
}));

vi.mock('@/lib/audit/accessBeacon', () => ({
  logPiiView: vi.fn(),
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
    getDocs: vi.fn(async () => ({
      docs: [],
    })),
  };
});

describe('domainContextFetchers.scope - Approvals 지점 스코프 getScopedDocs 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('fetchApprovalsContext off (ALL): getDocs 1회 원 쿼리 (지점 where 미추가)', async () => {
    setClientBranchScope('ALL');

    await fetchApprovalsContext('COMP_DEMO', { uid: 'u1', user_name: '홍길동' } as any);

    const calls = (firestore.getDocs as any).mock.calls;
    const approvalCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.paths?.includes('Approvals') || q?.ref?.paths?.includes('Approvals');
    });

    expect(approvalCall).toBeDefined();
    const approvalQ = approvalCall[0];
    const hasBranchWhere = approvalQ.constraints?.some(
      (c: any) => c.field === 'branch_uid'
    );
    expect(hasBranchWhere).toBeFalsy();
  });

  it("fetchApprovalsContext on (['BR_HQ']): getScopedDocs 를 통해 Approvals 에 branch_uid in 추가", async () => {
    setClientBranchScope(['BR_HQ']);

    await fetchApprovalsContext('COMP_DEMO', { uid: 'u1', user_name: '홍길동' } as any);

    const calls = (firestore.getDocs as any).mock.calls;
    const approvalCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.constraints?.some(
        (c: any) => c.field === 'branch_uid' && c.op === 'in'
      );
    });

    expect(approvalCall).toBeDefined();
    const approvalQ = approvalCall[0];
    const branchConstraint = approvalQ.constraints.find(
      (c: any) => c.field === 'branch_uid'
    );
    expect(branchConstraint.val).toEqual(['BR_HQ']);
  });
});
