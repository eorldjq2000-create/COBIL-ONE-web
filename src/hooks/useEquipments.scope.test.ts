import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useEquipments } from './useEquipments';

vi.mock('react', () => ({
  useState: vi.fn((init) => [init, vi.fn()]),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
  useRef: vi.fn((init) => ({ current: init })),
}));

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: vi.fn(() => vi.fn()),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: vi.fn(() => ({ t: (k: string) => k })),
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
    onSnapshot: vi.fn(() => vi.fn()),
  };
});

describe('useEquipments.scope - 설비 컬렉션 지점 스코프 실시간 구독 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('useEquipments off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useEquipments();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const equipCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.paths?.includes('Equipments') || q?.ref?.paths?.includes('Equipments');
    });

    expect(equipCall).toBeDefined();
    const equipQ = equipCall[0];
    const hasBranchWhere = equipQ.constraints?.some(
      (c: any) => c.field === 'branch_uid'
    );
    expect(hasBranchWhere).toBeFalsy();
  });

  it("useEquipments on (['BR_FACTORY_1']): subscribeScoped 를 통해 Equipments 에 branch_uid in 추가", () => {
    setClientBranchScope(['BR_FACTORY_1']);
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useEquipments();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const equipCall = calls.find((call: any[]) => {
      const q = call[0];
      return q?.constraints?.some(
        (c: any) => c.field === 'branch_uid' && c.op === 'in'
      );
    });

    expect(equipCall).toBeDefined();
    const equipQ = equipCall[0];
    const branchConstraint = equipQ.constraints.find(
      (c: any) => c.field === 'branch_uid'
    );
    expect(branchConstraint.val).toEqual(['BR_FACTORY_1']);
  });
});
