// @vitest-environment jsdom
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useJournalEntries } from './useJournalEntries';

const mockAppUser = { company_code: 'COMP_TEST_001', role: 'admin' };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: mockAppUser }) }));

const mockApiFetch = vi.fn();
vi.mock('@/lib/apiClient', () => ({ useApiClient: () => mockApiFetch }));
vi.mock('./journal/useJournalOcr', () => ({
  useJournalOcr: () => ({ isUploading: false, handleFileUpload: vi.fn(), runOcrScan: vi.fn() }),
}));

const mockSetApiEntries = vi.fn();
vi.mock('./journal/useJournalApi', () => ({
  useJournalApi: () => ({
    apiEntries: [],
    setApiEntries: mockSetApiEntries,
    isLoadingApi: false,
    loadEntries: vi.fn(),
    uploadJournalEntries: vi.fn(),
    handleStatusChange: vi.fn(),
  }),
}));

vi.mock('firebase/firestore', () => {
  const throwErr = () => { throw new Error('Firestore must not be called in v2 journal entries'); };
  return {
    collection: throwErr, doc: throwErr, query: throwErr, where: throwErr,
    orderBy: throwErr, limit: throwErr, startAfter: throwErr, onSnapshot: throwErr,
    getDocs: throwErr, getDoc: throwErr,
  };
});

vi.mock('@/lib/firebase', () => ({
  get db() { throw new Error('Firestore db must not be accessed in v2'); },
}));

describe('useJournalEntries.v2 - 전표 훅 v2 API 동작 및 Firestore 미사용 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('T1 - 전체 범위: 첫 로드 시 apiFetch 가 /api/v2/journal-entries 1회 호출, entries 반영, firestore 호출 0회', async () => {
    const items = [
      { id: 'entry-1', posting_date: '2026-02-01', description: '매출 전표' },
      { id: 'entry-2', posting_date: '2026-02-02', description: '매입 전표' },
    ];
    mockApiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/v2/journal-entries') return { ok: true, json: async () => ({ items }) };
      return { ok: false };
    });

    const { result } = renderHook(() => useJournalEntries());
    await waitFor(() => { expect(result.current.entries).toHaveLength(2); });
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/v2/journal-entries');
    expect(result.current.entries).toEqual(items);
  });

  it('T2 - 지점 범위: setClientBranchScope 시 요청 URL에 branch 쿼리 없음, 28개 초과 경고 없음', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockApiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/v2/journal-entries') return { ok: true, json: async () => ({ items: [] }) };
      return { ok: false };
    });

    setClientBranchScope(['B1', '공통']);
    const { unmount: u1 } = renderHook(() => useJournalEntries());
    await waitFor(() => { expect(mockApiFetch).toHaveBeenCalledTimes(1); });
    expect(mockApiFetch.mock.calls[0][0]).toBe('/api/v2/journal-entries');
    expect(mockApiFetch.mock.calls[0][0]).not.toContain('branch');
    expect(warnSpy).not.toHaveBeenCalled();
    u1();
    mockApiFetch.mockClear();

    const manyBranches = Array.from({ length: 30 }, (_, i) => `BRANCH_${i}`);
    setClientBranchScope(manyBranches);
    const { unmount: u2 } = renderHook(() => useJournalEntries());
    await waitFor(() => { expect(mockApiFetch).toHaveBeenCalledTimes(1); });
    expect(mockApiFetch.mock.calls[0][0]).toBe('/api/v2/journal-entries');
    expect(mockApiFetch.mock.calls[0][0]).not.toContain('branch');
    expect(warnSpy).not.toHaveBeenCalled();
    u2();
    warnSpy.mockRestore();
  });

  it('T3 - loadMore: 첫 50개 항목 시 hasMore=true, loadMore 호출 시 to 파라미터 URL 전송 및 중복 배제', async () => {
    const first50 = Array.from({ length: 50 }, (_, i) => ({
      id: `entry-${i + 1}`,
      posting_date: i === 49 ? '2026-01-31' : '2026-02-01',
    }));
    const secondBatch = [
      { id: 'entry-50', posting_date: '2026-01-31' },
      { id: 'entry-51', posting_date: '2026-01-20' },
    ];

    mockApiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/v2/journal-entries') return { ok: true, json: async () => ({ items: first50 }) };
      if (url === `/api/v2/journal-entries?to=${encodeURIComponent('2026-01-31')}`) {
        return { ok: true, json: async () => ({ items: secondBatch }) };
      }
      return { ok: false };
    });

    const { result } = renderHook(() => useJournalEntries());
    await waitFor(() => {
      expect(result.current.hasMore).toBe(true);
      expect(result.current.entries).toHaveLength(50);
    });

    await act(async () => { await result.current.loadMore(); });
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(mockApiFetch).toHaveBeenLastCalledWith(`/api/v2/journal-entries?to=${encodeURIComponent('2026-01-31')}`);
    expect(result.current.entries).toHaveLength(51);
    expect(result.current.hasMore).toBe(false);
  });

  it('T4 - hasMore=false 면 loadMore 호출 시 apiFetch 호출 수 불변', async () => {
    mockApiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/v2/journal-entries') {
        return { ok: true, json: async () => ({ items: [{ id: 'entry-1', posting_date: '2026-02-01' }] }) };
      }
      return { ok: false };
    });

    const { result } = renderHook(() => useJournalEntries());
    await waitFor(() => {
      expect(result.current.hasMore).toBe(false);
      expect(result.current.entries).toHaveLength(1);
    });
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    await act(async () => { await result.current.loadMore(); });
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it('T5 - 첫 응답이 ok:false 또는 실패: entries 는 비어 있고 hook 은 예외 없이 처리 (console.error 1회)', async () => {
    mockApiFetch.mockImplementation(async () => ({ ok: false }));
    const { result: r1, unmount: u1 } = renderHook(() => useJournalEntries());
    await waitFor(() => { expect(mockApiFetch).toHaveBeenCalledTimes(1); });
    expect(r1.current.entries).toEqual([]);
    u1();
    mockApiFetch.mockClear();

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApiFetch.mockImplementation(async () => { throw new Error('API_FETCH_FAILED'); });

    const { result: r2, unmount: u2 } = renderHook(() => useJournalEntries());
    await waitFor(() => { expect(mockApiFetch).toHaveBeenCalledTimes(1); });
    expect(r2.current.entries).toEqual([]);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith('Failed to load v2 journal entries:', expect.any(Error));
    errSpy.mockRestore();
    u2();
  });
});
