import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { useSalesOrders } from './useSalesOrders';
import { usePurchaseOrders } from './usePurchaseOrders';
import { useSalesCatalogData } from './sales/useSalesCatalogData';

const pendingEffects: (() => void)[] = [];

vi.mock('react', () => ({
  useState: vi.fn((init) => [init, vi.fn()]),
  useEffect: vi.fn((effect: () => void | (() => void)) => { pendingEffects.push(effect); }),
  useCallback: vi.fn((fn: any) => fn),
  useRef: vi.fn((init: any) => ({ current: init })),
}));

vi.mock('@/lib/firebase', () => ({ db: { _isDb: true } }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
  RankWeight: { 대표: 100, 이사: 90, 부장: 70, 과장: 50, 대리: 30, 사원: 10 },
}));
vi.mock('@/lib/apiClient', () => ({ useApiClient: vi.fn(() => vi.fn()), apiFetch: vi.fn() }));
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((db: any, ...paths: string[]) => ({ _type: 'collection', paths })),
  query: vi.fn((ref: any, ...constraints: any[]) => ({ _type: 'query', ref, constraints: [...(ref?.constraints || []), ...constraints] })),
  where: vi.fn((field: string, op: string, val: any) => ({ _type: 'where', field, op, val })),
  orderBy: vi.fn((field: string, dir: string) => ({ _type: 'orderBy', field, dir })),
  limit: vi.fn((n: number) => ({ _type: 'limit', n })),
  startAfter: vi.fn((doc: any) => ({ _type: 'startAfter', doc })),
  getDocs: vi.fn(async () => ({ docs: [{ id: 'list-1', data: () => ({ branch_id: 'BR_OTHER', list_name: '창고1' }) }], size: 1 })),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
  doc: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
}));

function flushEffects() {
  const current = [...pendingEffects];
  pendingEffects.length = 0;
  for (const eff of current) {
    eff();
  }
}

describe('BRE4 영업·구매·물류 지점 스코프 쿼리 및 이름 필터 우회 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pendingEffects.length = 0;
    setClientBranchScope('ALL');
    setAuthProviderForTest({
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    setAuthProviderForTest(null);
  });

  it('useSalesOrders off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: { role: 'master', company_code: 'COMP_1' },
    });

    useSalesOrders();
    flushEffects();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const soCall = calls.find((call: any[]) => call[0]?.ref?.paths?.includes('SalesOrders'));
    expect(soCall).toBeDefined();
    const soQ = soCall[0];
    const hasBranchWhere = soQ.constraints.some((c: any) => c.field === 'branch_uid');
    expect(hasBranchWhere).toBe(false);
  });

  it("useSalesOrders on (['BR_1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가", () => {
    setClientBranchScope(['BR_1', '공통']);
    (useAuth as any).mockReturnValue({
      appUser: { role: 'staff', rank: '사원', company_code: 'COMP_1' },
    });

    useSalesOrders();
    flushEffects();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const soCall = calls.find((call: any[]) => call[0]?.constraints?.some(
      (c: any) => c.field === 'branch_uid' && c.op === 'in'
    ));
    expect(soCall).toBeDefined();
    const branchConstraint = soCall[0].constraints.find((c: any) => c.field === 'branch_uid');
    expect(branchConstraint.val).toEqual(['BR_1', '공통']);
  });

  it('usePurchaseOrders off (ALL): 지점 사원인 경우 기존 where branch_id 조건 적용', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: { role: 'staff', rank: '사원', branch_id: 'BR_OLD', company_code: 'COMP_1' },
    });

    usePurchaseOrders();
    flushEffects();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const poCall = calls.find((call: any[]) => call[0]?.ref?.paths?.includes('PurchaseOrders'));
    expect(poCall).toBeDefined();
    const poQ = poCall[0];
    const hasBranchId = poQ.constraints.some((c: any) => c.field === 'branch_id' && c.val === 'BR_OLD');
    expect(hasBranchId).toBe(true);
    const hasBranchUid = poQ.constraints.some((c: any) => c.field === 'branch_uid');
    expect(hasBranchUid).toBe(false);
  });

  it("usePurchaseOrders on (['BR_1']): 기존 branch_id 조건 우회하고 branch_uid in 절 추가", () => {
    setClientBranchScope(['BR_1']);
    (useAuth as any).mockReturnValue({
      appUser: { role: 'staff', rank: '사원', branch_id: 'BR_OLD', company_code: 'COMP_1' },
    });

    usePurchaseOrders();
    flushEffects();

    const calls = (firestore.onSnapshot as any).mock.calls;
    const poCall = calls.find((call: any[]) => call[0]?.constraints?.some(
      (c: any) => c.field === 'branch_uid' && c.op === 'in'
    ));
    expect(poCall).toBeDefined();
    const poQ = poCall[0];
    const hasBranchId = poQ.constraints.some((c: any) => c.field === 'branch_id');
    expect(hasBranchId).toBe(false);
    const branchUidConstraint = poQ.constraints.find((c: any) => c.field === 'branch_uid');
    expect(branchUidConstraint.val).toEqual(['BR_1']);
  });

  it("useSalesCatalogData on (['BR_1']): getScopedDocs 로 Inventory_Lists 조회 시 branch_uid in 절 추가", async () => {
    setClientBranchScope(['BR_1']);
    (useAuth as any).mockReturnValue({
      appUser: { role: 'staff', rank: '사원', branch: 'BR_OLD', company_code: 'COMP_1' },
    });

    useSalesCatalogData({ appUser: { role: 'staff', rank: '사원', branch: 'BR_OLD', company_code: 'COMP_1' }, currentViewBranchId: 'BR_OLD' });
    flushEffects();

    const getDocsCalls = (firestore.getDocs as any).mock.calls;
    const listCall = getDocsCalls.find((call: any[]) => call[0]?.constraints?.some(
      (c: any) => c.field === 'branch_uid' && c.op === 'in'
    ));
    expect(listCall).toBeDefined();
    const branchUidConstraint = listCall[0].constraints.find((c: any) => c.field === 'branch_uid');
    expect(branchUidConstraint.val).toEqual(['BR_1']);
  });
});
