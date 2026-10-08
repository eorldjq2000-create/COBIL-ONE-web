import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

const { mocks, docStore, writes } = vi.hoisted(() => {
  const docStore = new Map<string, any>();
  const writes: WriteOp[] = [];

  const makeDocRef = (path: string, id: string): any => ({
    id, path,
    get: vi.fn(async () => ({ exists: docStore.get(path) !== undefined, id, data: () => docStore.get(path) })),
    collection: (sub: string) => ({
      doc: (subId = 'mock-id') => makeDocRef(`${path}/${sub}/${subId}`, subId),
    }),
  });

  const adminDb = {
    collection: (col: string) => ({
      doc: (docId: string) => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: false }) })),
        collection: (sub: string) => ({
          doc: (subId?: string) => {
            if (sub === 'Inventory_Transactions') return makeDocRef(`Companies/${docId}/Inventory_Transactions/mock-tx-id`, 'mock-tx-id');
            if (sub === 'Locations') return makeDocRef(`Companies/${docId}/Locations/${subId || 'mock-loc-id'}`, subId || 'mock-loc-id');
            return {
              collection: () => ({
                doc: () => makeDocRef(`Companies/${docId}/Lists/WH-1/Items/mock-item-id`, 'mock-item-id'),
              }),
            };
          },
        }),
      }),
    }),
    batch: () => ({
      set: (ref: any, data: any) => { writes.push({ op: 'set', path: ref.path, data }); },
      update: (ref: any, data: any) => { writes.push({ op: 'update', path: ref.path, data }); },
      commit: vi.fn(async () => undefined),
    }),
  };

  const mocks = {
    verifyUser: vi.fn(),
    checkWritePermission: vi.fn(),
    adminDb,
  };

  return { mocks, docStore, writes };
});

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') },
}));

import { POST } from './route';

describe('POST /api/inventory/items — Golden Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes.length = 0;
    docStore.clear();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', branch_uid: 'HQ' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendPost = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/items', {
      method: 'POST',
      body: JSON.stringify(body),
    }));

  it('초기 수량 0(IT 없음)', async () => {
    const res = await sendPost({
      company_code: 'COMP-A', listId: 'WH-1', folderId: 'F-1',
      item_name: '신규자재', quantity: 0, safety_stock: 10,
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        op: 'set',
        path: 'Companies/COMP-A/Lists/WH-1/Items/mock-item-id',
        data: {
          folder_id: 'F-1', company_code: 'COMP-A', is_deleted: false,
          quantity: 0, safety_stock: 10, status: '품절',
          item_name: '신규자재', created_at: 'SENTINEL_TS', updated_at: 'SENTINEL_TS',
        },
      },
    ]);
  });

  it('초기 수량 5', async () => {
    const res = await sendPost({
      company_code: 'COMP-A', listId: 'WH-1', folderId: 'F-1',
      item_name: '신규자재', quantity: 5, safety_stock: 10,
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        op: 'set',
        path: 'Companies/COMP-A/Lists/WH-1/Items/mock-item-id',
        data: {
          folder_id: 'F-1', company_code: 'COMP-A', is_deleted: false,
          quantity: 5, safety_stock: 10, status: '부족',
          item_name: '신규자재', created_at: 'SENTINEL_TS', updated_at: 'SENTINEL_TS',
        },
      },
      {
        op: 'set',
        path: 'Companies/COMP-A/Inventory_Transactions/mock-tx-id',
        data: {
          company_code: 'COMP-A', branch_id: '공통', list_id: 'WH-1', folder_id: 'F-1',
          item_id: 'mock-item-id', item_name: '신규자재', sku_code: '',
          type: 'IN', quantity: 5, memo: '신규 자재 직접 등록 (초기 입고)',
          user_name: '테스터', created_by: 'user-1',
          date: expect.any(String), month: expect.any(String),
          created_at: 'SENTINEL_TS', reason_code: 'RECEIPT', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('위치 연결', async () => {
    docStore.set('Companies/COMP-A/Locations/loc-1', {
      code: 'A-01-01', warehouse_id: 'WH-1', is_active: true,
    });
    const res = await sendPost({
      company_code: 'COMP-A', listId: 'WH-1', folderId: 'F-1',
      item_name: '신규자재', quantity: 5, safety_stock: 10, location_id: 'loc-1',
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        op: 'set',
        path: 'Companies/COMP-A/Lists/WH-1/Items/mock-item-id',
        data: {
          folder_id: 'F-1', company_code: 'COMP-A', is_deleted: false,
          quantity: 5, safety_stock: 10, status: '부족',
          item_name: '신규자재', location_id: 'loc-1', location: 'A-01-01',
          created_at: 'SENTINEL_TS', updated_at: 'SENTINEL_TS',
        },
      },
      {
        op: 'set',
        path: 'Companies/COMP-A/Inventory_Transactions/mock-tx-id',
        data: {
          company_code: 'COMP-A', branch_id: '공통', list_id: 'WH-1', folder_id: 'F-1',
          item_id: 'mock-item-id', item_name: '신규자재', sku_code: '',
          type: 'IN', quantity: 5, memo: '신규 자재 직접 등록 (초기 입고)',
          user_name: '테스터', created_by: 'user-1',
          date: expect.any(String), month: expect.any(String),
          created_at: 'SENTINEL_TS', reason_code: 'RECEIPT', branch_uid: 'HQ',
        },
      },
    ]);
  });
});
