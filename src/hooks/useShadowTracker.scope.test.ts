import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { useShadowTracker } from './useShadowTracker';

const { fetchMock, setErpDbMock } = vi.hoisted(() => {
  const fetchMock = vi.fn();
  const setErpDbMock = vi.fn();
  return { fetchMock, setErpDbMock };
});

vi.mock('react', () => ({
  useState: vi.fn((init) => {
    if (Array.isArray(init)) {
      return [init, setErpDbMock];
    }
    return [init, vi.fn()];
  }),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
  useCallback: vi.fn((fn: any) => fn),
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: vi.fn(() => fetchMock),
  apiFetch: vi.fn(),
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
    fetchMock.mockReset();
    setErpDbMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ rows: [] }),
    });
  });

  it('ALL 범위: production-orders limit=100 1회 조회', async () => {
    setClientBranchScope('ALL');
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();
    await new Promise((r) => setTimeout(r, 10));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/r/production-orders?limit=100');
    expect(fetchMock.mock.calls[0][1]?.headers?.['x-company-id']).toBe('COMP_DEMO');
    expect((firestore.onSnapshot as any).mock.calls.length).toBe(0);
  });

  it("범위 ['BR_1','공통'] 이어도 요청에 지점 조건 없음", async () => {
    setClientBranchScope(['BR_1', '공통']);
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();
    await new Promise((r) => setTimeout(r, 10));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/r/production-orders?limit=100');
    expect(fetchMock.mock.calls[0][0]).not.toContain('branch');
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty('x-branch-id');
  });

  it('company_code 없으면 요청 0회', async () => {
    (useAuth as any).mockReturnValue({
      appUser: {},
    });

    useShadowTracker();
    await new Promise((r) => setTimeout(r, 10));

    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('rows 매핑', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        rows: [
          {
            id: 'abcdef',
            document_no: 'PRD-1',
            planned_quantity: '500',
            status: 'RELEASED',
            due_date: '2026-11-05T00:00:00Z',
          },
        ],
      }),
    });
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();
    await new Promise((r) => setTimeout(r, 10));

    expect(setErpDbMock).toHaveBeenCalled();
    const mapped = setErpDbMock.mock.calls[0][0];
    expect(mapped.length).toBe(1);
    expect(mapped[0].processId).toBe('PRD-1');
    expect(mapped[0].quantity).toBe(500);
    expect(mapped[0].date).toBe('2026-11-05');
  });

  it('!ok 이면 setErpDb 미호출', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
    });
    (useAuth as any).mockReturnValue({
      appUser: {
        company_code: 'COMP_DEMO',
      },
    });

    useShadowTracker();
    await new Promise((r) => setTimeout(r, 10));

    expect(setErpDbMock).toHaveBeenCalledTimes(0);
  });
});
