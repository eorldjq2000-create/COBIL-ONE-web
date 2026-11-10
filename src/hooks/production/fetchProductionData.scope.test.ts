import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as firestore from 'firebase/firestore';
import { setClientBranchScope } from '@/lib/branch/clientScope';
import { fetchProductionData } from './fetchProductionData';

vi.mock('@/lib/firebase', () => ({
  db: { _isDb: true },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((db: any, ...paths: string[]) => ({ _type: 'collection', paths })),
  query: vi.fn((ref: any, ...constraints: any[]) => ({ _type: 'query', ref, constraints: [...(ref?.constraints || []), ...constraints] })),
  where: vi.fn((field: string, op: string, val: any) => ({ _type: 'where', field, op, val })),
  getDocs: vi.fn(async () => ({ docs: [] })),
}));

function createMockFetch(overrides?: {
  warehouses?: any[];
  boms?: any[];
  orders?: any[];
  summary?: any;
  fail?: boolean;
}) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (overrides?.fail) {
      return { ok: false, status: 500, json: async () => ({}) } as Response;
    }
    if (url.startsWith('/api/v2/r/warehouses')) {
      const rows = overrides?.warehouses ?? [
        { id: 'wh-1', name: '창고1', branch_id: '지점1' },
        { id: 'wh-2', name: '창고2', branch_id: '지점2' },
      ];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/r/boms')) {
      const rows = overrides?.boms ?? [];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/r/production-orders')) {
      const rows = overrides?.orders ?? [
        { id: 'po-1', warehouse_id: 'wh-1' },
        { id: 'po-2', warehouse_id: 'wh-2' },
      ];
      return { ok: true, json: async () => ({ rows }) } as Response;
    }
    if (url.startsWith('/api/v2/production/overview')) {
      const summary = overrides?.summary ?? { total: 10 };
      return { ok: true, json: async () => ({ summary }) } as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  });
}

describe('fetchProductionData.scope - 생산데이터 지점 스코프 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setClientBranchScope('ALL');
  });

  it('v2 경로 4개 각 1회', async () => {
    const mockFetch = createMockFetch();
    const appUser: any = { role: 'staff', company_code: 'COMP_1' };

    await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: 'ALL',
      apiFetch: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(4);
    const calledUrls = mockFetch.mock.calls.map(([url]) => url);
    expect(calledUrls).toContain('/api/v2/r/warehouses');
    expect(calledUrls).toContain('/api/v2/r/boms');
    expect(calledUrls).toContain('/api/v2/r/production-orders');
    expect(calledUrls).toContain('/api/v2/production/overview?starts_on=2026-10-01&ends_on=2026-10-31');
    expect((firestore.getDocs as any).mock.calls.length).toBe(0);
  });

  it('x-company-id 는 항상, x-branch-id 는 ALL 이 아닐 때만', async () => {
    const appUser: any = { role: 'staff', company_code: 'COMP_1' };

    // Case 1: currentViewBranchId === '지점1' (둘 다 있음)
    const mockFetch1 = createMockFetch();
    await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetch1,
    });
    expect(mockFetch1).toHaveBeenCalledTimes(4);
    mockFetch1.mock.calls.forEach(([, init]) => {
      const headers = (init?.headers as Record<string, string>) || {};
      expect(headers['x-company-id']).toBe('COMP_1');
      expect(headers['x-branch-id']).toBe('지점1');
    });

    // Case 2: currentViewBranchId === 'ALL' (x-branch-id 키 없음)
    const mockFetch2 = createMockFetch();
    await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: 'ALL',
      apiFetch: mockFetch2,
    });
    expect(mockFetch2).toHaveBeenCalledTimes(4);
    mockFetch2.mock.calls.forEach(([, init]) => {
      const headers = (init?.headers as Record<string, string>) || {};
      expect(headers['x-company-id']).toBe('COMP_1');
      expect(headers).not.toHaveProperty('x-branch-id');
    });

    // Case 3: currentViewBranchId === null (x-branch-id 키 없음)
    const mockFetch3 = createMockFetch();
    await fetchProductionData({
      appUser,
      targetMonth: '2026-10',
      currentViewBranchId: null,
      apiFetch: mockFetch3,
    });
    expect(mockFetch3).toHaveBeenCalledTimes(4);
    mockFetch3.mock.calls.forEach(([, init]) => {
      const headers = (init?.headers as Record<string, string>) || {};
      expect(headers['x-company-id']).toBe('COMP_1');
      expect(headers).not.toHaveProperty('x-branch-id');
    });
  });

  it('company_code 없으면 null 반환, fetch 0회', async () => {
    const mockFetch = createMockFetch();
    const result = await fetchProductionData({
      appUser: { role: 'staff' } as any,
      targetMonth: '2026-10',
      currentViewBranchId: '지점1',
      apiFetch: mockFetch,
    });
    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });
});
