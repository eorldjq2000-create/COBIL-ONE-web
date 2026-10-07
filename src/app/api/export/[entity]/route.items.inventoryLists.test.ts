import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  checkViewPermission: vi.fn(),
  itemsQueriedLists: [] as string[],
}));

let inventoryListsData: Array<{ id: string; data: Record<string, unknown> }> = [];
let itemsByListId: Record<string, Array<Record<string, unknown>>> = {};

const mockAdminDb: any = {
  collection: (col: string) => {
    if (col !== 'Companies') return { doc: () => ({ collection: () => ({ limit: () => ({ get: vi.fn() }) }) }) };
    return {
      doc: () => ({
        collection: (subCol: string) => {
          if (subCol === 'Lists') {
            return {
              limit: () => ({ get: async () => ({ docs: [] }) }),
              get: async () => ({ docs: [] }),
              doc: (listId: string) => ({
                collection: (nestedCol: string) => nestedCol !== 'Items' ? {} : ({
                  limit: (limitCount: number) => ({
                    get: async () => {
                      mocks.itemsQueriedLists.push(listId);
                      const items = itemsByListId[listId] || [];
                      return { docs: items.slice(0, limitCount).map((it, idx) => ({ id: `item-${idx}`, data: () => it })) };
                    },
                  }),
                }),
              }),
            };
          }
          if (subCol === 'Inventory_Lists') {
            return {
              limit: (limitCount: number) => ({
                get: async () => ({
                  docs: inventoryListsData.slice(0, limitCount).map((l) => ({
                    id: l.id,
                    data: () => l.data,
                  })),
                }),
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

describe('GET /api/export/items FIX-SX2 (route.items.inventoryLists)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.itemsQueriedLists = [];
    inventoryListsData = [];
    itemsByListId = {};
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'user_1', role: 'admin' },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 10 });
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('운영 조건: Lists 나열 빈 결과, Inventory_Lists 활성 1개 + 삭제 1개, 품목 3개 -> 응답 3행+헤더, 삭제 창고 조회 0회', async () => {
    inventoryListsData = [
      { id: 'wh-active', data: { list_name: '활성창고', branch_id: 'b1', is_deleted: false } },
      { id: 'wh-deleted', data: { list_name: '삭제창고', branch_id: 'b1', is_deleted: true } },
    ];
    itemsByListId = {
      'wh-active': [
        { sku_code: 'SKU-1', item_name: '활성품목1' },
        { sku_code: 'SKU-2', item_name: '활성품목2' },
        { sku_code: 'SKU-3', item_name: '활성품목3' },
      ],
      'wh-deleted': [
        { sku_code: 'DEL-1', item_name: '삭제품목1' },
      ],
    };

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const rows = text.split('\r\n');
    expect(rows.length).toBe(4);

    const header = rows[0].split(',');
    expect(header).toContain('목록');
    expect(rows[1]).toContain('활성창고');
    expect(rows[2]).toContain('활성창고');
    expect(rows[3]).toContain('활성창고');
    expect(text).not.toContain('삭제창고');

    expect(mocks.itemsQueriedLists).toEqual(['wh-active']);
    expect(mocks.itemsQueriedLists).not.toContain('wh-deleted');
  });

  it('Inventory_Lists 0개 -> 헤더만', async () => {
    inventoryListsData = [];

    const req = new NextRequest('http://localhost/api/export/items?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'items' }) });
    expect(res.status).toBe(200);

    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const rows = text.split('\r\n');
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain('목록');
    expect(mocks.itemsQueriedLists.length).toBe(0);
  });
});
