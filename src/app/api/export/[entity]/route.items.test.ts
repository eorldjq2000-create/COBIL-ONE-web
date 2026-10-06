import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  checkViewPermission: vi.fn(),
  firestoreReads: 0,
  itemsQueriedLists: [] as string[],
}));

let listsData: Array<{ id: string; name: string; items: Array<Record<string, unknown>> }> = [];

const mockAdminDb: any = {
  collection: (col: string) => {
    if (col !== 'Companies') return { doc: () => ({ collection: () => ({ limit: () => ({ get: vi.fn() }) }) }) };
    return {
      doc: () => ({
        collection: (subCol: string) => {
          if (subCol === 'Lists') {
            return {
              limit: (limitCount: number) => ({
                get: async () => {
                  mocks.firestoreReads += 1;
                  return {
                    docs: listsData.slice(0, limitCount).map((l) => ({
                      id: l.id,
                      data: () => ({ list_name: l.name }),
                    })),
                  };
                },
              }),
              doc: (listId: string) => ({
                collection: (nestedCol: string) => {
                  if (nestedCol === 'Items') {
                    return {
                      limit: (itemLimit: number) => ({
                        get: async () => {
                          mocks.firestoreReads += 1;
                          mocks.itemsQueriedLists.push(listId);
                          const list = listsData.find((l) => l.id === listId);
                          const items = list ? list.items.slice(0, itemLimit) : [];
                          return { docs: items.map((it, idx) => ({ id: `item-${idx}`, data: () => it })) };
                        },
                      }),
                    };
                  }
                  return {};
                },
              }),
            };
          }
          return {};
        },
      }),
    };
  },
};

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockAdminDb }));

import { GET } from './route';

describe('GET /api/export/items FIX-SX (route.items)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.firestoreReads = 0;
    mocks.itemsQueriedLists = [];
    listsData = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'admin' },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 10 });
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('Lists 2개·각 Items 3개 → 6행 + 목록 열', async () => {
    listsData = [
      {
        id: 'L1',
        name: '제1창고',
        items: [
          { sku_code: 'A-1', item_name: '품목1' },
          { sku_code: 'A-2', item_name: '품목2' },
          { sku_code: 'A-3', item_name: '품목3' },
        ],
      },
      {
        id: 'L2',
        name: '제2창고',
        items: [
          { sku_code: 'B-1', item_name: '품목4' },
          { sku_code: 'B-2', item_name: '품목5' },
          { sku_code: 'B-3', item_name: '품목6' },
        ],
      },
    ];

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const rows = text.split('\r\n');
    expect(rows.length).toBe(7); // 헤더 1행 + 품목 6행

    const header = rows[0].split(',');
    expect(header).toContain('목록');
    expect(rows[1]).toContain('제1창고');
    expect(rows[4]).toContain('제2창고');
  });

  it('품목 0개 → 헤더만', async () => {
    listsData = [{ id: 'L1', name: '빈창고', items: [] }];

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const rows = text.split('\r\n');
    expect(rows.length).toBe(1); // 헤더만
    expect(rows[0]).toContain('목록');
  });

  it('5,001건 → 5,000 + 헤더', async () => {
    const items5001 = Array.from({ length: 5001 }, (_, i) => ({
      sku_code: `SKU-${i}`,
      item_name: `품목-${i}`,
    }));
    listsData = [{ id: 'L1', name: '대용량창고', items: items5001 }];

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Export-Truncated')).toBe('1');

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const rows = text.split('\r\n');
    expect(rows.length).toBe(5001); // 헤더 1행 + 5,000행
  });

  it('목록 3개, 첫 목록 Items 5001개 → 응답 5001행 + Truncated 1, 2·3번째 목록 Items 조회 0회', async () => {
    const items5001 = Array.from({ length: 5001 }, (_, i) => ({ sku_code: `S-${i}`, item_name: `품목-${i}` }));
    listsData = [
      { id: 'L1', name: '창고1', items: items5001 },
      { id: 'L2', name: '창고2', items: [{ sku_code: 'S-x', item_name: '품목x' }] },
      { id: 'L3', name: '창고3', items: [{ sku_code: 'S-y', item_name: '품목y' }] },
    ];

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Export-Truncated')).toBe('1');

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    expect(text.split('\r\n').length).toBe(5001);
    expect(mocks.itemsQueriedLists.filter((id) => id === 'L2' || id === 'L3').length).toBe(0);
    expect(mocks.itemsQueriedLists).toEqual(['L1']);
  });

  it('사용자 4번째 요청 429·Firestore 읽기 0', async () => {
    mocks.checkRateLimit.mockImplementation(async (key: string, max: number) => {
      if (key === 'export:user_1' && max === 3) {
        return { success: false, remaining: 0 };
      }
      return { success: true, remaining: 1 };
    });

    const req = new NextRequest('http://localhost/api/export/items');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(429);
    expect(mocks.firestoreReads).toBe(0);
  });

  it('회사 5번째 요청(다른 사용자) 429', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_2', role: 'admin' },
    });
    mocks.checkRateLimit.mockImplementation(async (key: string, max: number) => {
      if (key === 'export:company:COMP_A' && max === 4) {
        return { success: false, remaining: 0 };
      }
      return { success: true, remaining: 1 };
    });

    const req = new NextRequest('http://localhost/api/export/items');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(429);
    expect(mocks.firestoreReads).toBe(0);
  });
});
