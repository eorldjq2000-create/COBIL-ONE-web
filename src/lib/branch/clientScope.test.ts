import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import {
  setClientBranchScope,
  getClientBranchScope,
  getScopedDocs,
  subscribeScoped,
} from './clientScope';

vi.mock('firebase/firestore', () => {
  return {
    getDocs: vi.fn(),
    onSnapshot: vi.fn(),
    query: vi.fn((baseQ: any, ...constraints: any[]) => ({
      _isQuery: true,
      baseQ,
      constraints: [...(baseQ?.constraints || []), ...constraints],
    })),
    where: vi.fn((field: string, op: string, val: any) => ({
      type: 'where',
      field,
      op,
      val,
    })),
  };
});

vi.mock('@/lib/firebase', () => ({ db: {} }));

describe('clientScope - 클라이언트 지점 스코프 헬퍼', () => {
  const mockQ = { _isQuery: true, constraints: [] } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('로컬 설치형이면 Firestore 를 부르지 않고 빈 결과를 준다', async () => {
    const prev = process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    try {
      setClientBranchScope('ALL');
      const result = await getScopedDocs(mockQ);
      expect(firestore.getDocs).not.toHaveBeenCalled();
      expect(result.docs).toEqual([]);
      const onNext = vi.fn();
      const unsub = subscribeScoped(mockQ, onNext);
      expect(firestore.onSnapshot).not.toHaveBeenCalled();
      expect(onNext).toHaveBeenCalledTimes(1);
      expect(typeof unsub).toBe('function');
    } finally {
      if (prev === undefined) delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
      else process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = prev;
    }
  });

  it('기본 스코프는 ALL 이며, null 전달 시 ALL 로 리셋된다', () => {
    expect(getClientBranchScope()).toBe('ALL');
    setClientBranchScope(['B1']);
    expect(getClientBranchScope()).toEqual(['B1']);
    setClientBranchScope(null);
    expect(getClientBranchScope()).toBe('ALL');
  });

  it("'ALL' → getDocs 1회·같은 객체·같은 반환 / onSnapshot 1회 원 쿼리", async () => {
    setClientBranchScope('ALL');
    const mockSnap = { docs: [{ id: 'd1' }] } as any;
    (firestore.getDocs as any).mockResolvedValue(mockSnap);

    const result = await getScopedDocs(mockQ);
    expect(firestore.getDocs).toHaveBeenCalledTimes(1);
    expect(firestore.getDocs).toHaveBeenCalledWith(mockQ);
    expect(result).toBe(mockSnap);

    const mockUnsub = vi.fn();
    (firestore.onSnapshot as any).mockReturnValue(mockUnsub);
    const onNext = vi.fn();
    const unsub = subscribeScoped(mockQ, onNext);

    expect(firestore.onSnapshot).toHaveBeenCalledTimes(1);
    expect(firestore.onSnapshot).toHaveBeenCalledWith(mockQ, onNext, undefined);
    expect(unsub).toBe(mockUnsub);
  });

  it("['B1','공통'] → where 1개 추가 쿼리 1개", async () => {
    setClientBranchScope(['B1', '공통']);
    const mockSnap = { docs: [] } as any;
    (firestore.getDocs as any).mockResolvedValue(mockSnap);

    await getScopedDocs(mockQ);
    expect(firestore.query).toHaveBeenCalledTimes(1);
    expect(firestore.where).toHaveBeenCalledWith('branch_uid', 'in', ['B1', '공통']);
    expect(firestore.getDocs).toHaveBeenCalledTimes(1);
  });

  it('31개 → 2개 병합·중복 제거 (orderBy 및 limit 반영)', async () => {
    const scope31 = Array.from({ length: 31 }, (_, i) => `B_${i}`);
    setClientBranchScope(scope31);

    const docA = { id: 'd1', ref: { path: 'col/d1' }, data: () => ({ val: 10 }) };
    const docB = { id: 'd2', ref: { path: 'col/d2' }, data: () => ({ val: 20 }) };
    const docADup = { id: 'd1', ref: { path: 'col/d1' }, data: () => ({ val: 10 }) };

    (firestore.getDocs as any).mockImplementation((q: any) => {
      const inClause = q.constraints?.[0]?.val;
      if (inClause?.length === 30) {
        return Promise.resolve({ docs: [docA, docB] });
      }
      return Promise.resolve({ docs: [docADup] });
    });

    const result = await getScopedDocs(mockQ, {
      orderBy: 'val',
      direction: 'desc',
      limit: 10,
    });

    expect(firestore.query).toHaveBeenCalledTimes(2);
    expect(firestore.getDocs).toHaveBeenCalledTimes(2);
    expect(result.docs).toHaveLength(2);
    expect(result.docs[0].id).toBe('d2'); // desc 정렬: 20 -> 10
    expect(result.docs[1].id).toBe('d1');
    expect(result.size).toBe(2);
    expect(result.empty).toBe(false);
  });

  it('baseDisjunctions 10 + 범위 4 → 2개 (floor(30/10) = 3)', async () => {
    const scope4 = ['B1', 'B2', 'B3', 'B4'];
    setClientBranchScope(scope4);
    (firestore.getDocs as any).mockResolvedValue({ docs: [] });

    await getScopedDocs(mockQ, { baseDisjunctions: 10 });
    expect(firestore.query).toHaveBeenCalledTimes(2);
    expect(firestore.where).toHaveBeenNthCalledWith(1, 'branch_uid', 'in', ['B1', 'B2', 'B3']);
    expect(firestore.where).toHaveBeenNthCalledWith(2, 'branch_uid', 'in', ['B4']);
  });

  it('onError 전달 (어느 서브쿼리 실패 시 onError 호출)', () => {
    const scope31 = Array.from({ length: 31 }, (_, i) => `B_${i}`);
    setClientBranchScope(scope31);

    let errorCallback: any;
    (firestore.onSnapshot as any).mockImplementation((_q: any, _next: any, err: any) => {
      if (!errorCallback) errorCallback = err;
      return vi.fn();
    });

    const onError = vi.fn();
    subscribeScoped(mockQ, vi.fn(), onError);

    const testError = new Error('Permission denied');
    errorCallback(testError);
    expect(onError).toHaveBeenCalledWith(testError);
  });

  it('해제 함수가 모든 리스너 해제 (다중 쿼리 unsubscribe 모두 실행)', () => {
    const scope31 = Array.from({ length: 31 }, (_, i) => `B_${i}`);
    setClientBranchScope(scope31);

    const unsub1 = vi.fn();
    const unsub2 = vi.fn();
    (firestore.onSnapshot as any)
      .mockReturnValueOnce(unsub1)
      .mockReturnValueOnce(unsub2);

    const masterUnsub = subscribeScoped(mockQ, vi.fn());
    expect(unsub1).not.toHaveBeenCalled();
    expect(unsub2).not.toHaveBeenCalled();

    masterUnsub();
    expect(unsub1).toHaveBeenCalledTimes(1);
    expect(unsub2).toHaveBeenCalledTimes(1);
  });
});
