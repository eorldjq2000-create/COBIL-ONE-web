import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useAuth } from '@/contexts/AuthContext';
import { useJournalEntries } from './useJournalEntries';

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

let mockLastVisible: any = null;

vi.mock('react', () => ({
  useState: vi.fn((init) => {
    if (init === null) {
      return [mockLastVisible, (v: any) => { mockLastVisible = v; }];
    }
    return [init, vi.fn()];
  }),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: vi.fn(() => vi.fn()),
}));

vi.mock('./journal/useJournalOcr', () => ({
  useJournalOcr: () => ({ isUploading: false, handleFileUpload: vi.fn(), runOcrScan: vi.fn() }),
}));

vi.mock('./journal/useJournalApi', () => ({
  useJournalApi: () => ({
    apiEntries: [],
    setApiEntries: vi.fn(),
    isLoadingApi: false,
    loadEntries: vi.fn(),
    uploadJournalEntries: vi.fn(),
    handleStatusChange: vi.fn(),
  }),
}));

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
    orderBy: vi.fn((field: string, dir: string) => ({
      _type: 'orderBy',
      field,
      dir,
    })),
    limit: vi.fn((n: number) => ({
      _type: 'limit',
      n,
    })),
    startAfter: vi.fn((doc: any) => ({
      _type: 'startAfter',
      doc,
    })),
    onSnapshot: vi.fn(),
    getDocs: vi.fn(async () => ({ docs: [] })),
  };
});

describe('useJournalEntries.scope - 전표 지점 스코프 및 커서 제한 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
    mockLastVisible = null;
  });

  it('useJournalEntries off (ALL): onSnapshot 원 쿼리', () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: { company_code: 'COMP_1', role: 'staff' },
    });

    useJournalEntries();

    const calls = (firestore.onSnapshot as any).mock.calls;
    expect(calls.length).toBe(1);
    const constraints = getAllConstraints(calls[0][0]);
    const hasBranchWhere = constraints.some((c: any) => c.field === 'branch_uid');
    expect(hasBranchWhere).toBe(false);
  });

  it('useJournalEntries on (["B1", "공통"]): subscribeScoped 로 branch_uid in 절 추가', () => {
    setClientBranchScope(['B1', '공통']);
    (useAuth as any).mockReturnValue({
      appUser: { company_code: 'COMP_1', role: 'staff' },
    });

    useJournalEntries();

    const calls = (firestore.onSnapshot as any).mock.calls;
    expect(calls.length).toBe(1);
    const constraints = getAllConstraints(calls[0][0]);
    const branchWhere = constraints.find(
      (c: any) => c.field === 'branch_uid' && c.op === 'in'
    );
    expect(branchWhere).toBeDefined();
    expect(branchWhere.val).toEqual(['B1', '공통']);
  });

  it('loadMore 커서 제한: 28개 초과 지점 스코프 시 콘솔 경고 및 쿼리 생략', async () => {
    const manyBranches = Array.from({ length: 30 }, (_, i) => `B_${i}`);
    setClientBranchScope(manyBranches);

    (useAuth as any).mockReturnValue({
      appUser: { company_code: 'COMP_1', role: 'staff' },
    });

    // 커서가 존재하도록 설정
    mockLastVisible = { id: 'entry-1', data: () => ({ id: 'entry-1' }) };

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const hook = useJournalEntries();
    // loadMore 실행
    await hook.loadMore();

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('28개 초과')
    );
    // getDocs 추가 호출 없음
    expect(firestore.getDocs).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
