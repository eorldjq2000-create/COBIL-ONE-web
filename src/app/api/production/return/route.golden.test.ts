import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { toKstDateString } from '@/lib/kst';
import { POST } from './route';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('POST /api/production/return — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let docStore: Map<string, any>;
  let transaction: any;
  let mockDb: any;
  const dateStr = toKstDateString();

  const makeDocRef = (path: string, id: string) => ({
    id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    docStore = new Map();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', branch_uid: 'HQ' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.endsWith('Lists/WH-1/Items') || ref.path === 'Companies/COMP-A/Lists/WH-1/Items') {
          const docs: any[] = [];
          for (const [k, v] of docStore.entries()) {
            if (k.startsWith('Companies/COMP-A/Lists/WH-1/Items/')) {
              const itemId = k.split('/').pop()!;
              docs.push({ id: itemId, ref: makeDocRef(k, itemId), data: () => v });
            }
          }
          return { docs };
        }
        const stored = docStore.get(ref.path);
        return { exists: stored !== undefined, id: ref.id, data: () => stored };
      }),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); docStore.set(ref.path, data); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data }); }),
    };
    mockDb = {
      collection: (col: string) => makeColRef(col),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const baseOrder = {
    status: 'IN_PROGRESS', warehouse_id: 'WH-1', warehouse_name: '본사창고',
    required_materials: [{ name: '자재 A', sku_code: 'MAT-A', required_qty: 10 }], returned_materials: [], branch_uid: 'HQ',
  };

  const runPost = (items: Array<{ name: string; qty: number }>) =>
    POST(new NextRequest('http://localhost:3000/api/production/return', {
      method: 'POST', body: JSON.stringify({ orderId: 'ORD-1', items }),
    }));

  it('기존 품목', async () => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', baseOrder);
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-A', { item_name: '자재 A', sku_code: 'MAT-A', quantity: 5, safety_stock: 5 });

    const res = await runPost([{ name: '자재 A', qty: 3 }]);
    expect(res.status).toBe(200);

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-A', data: { quantity: 8, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납', order_id: 'ORD-1', item_id: 'MAT-A', item_name: '자재 A', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 3, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 자재 반납 (ORD-1)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { returned_materials: [{ name: '자재 A', qty: 3, returned_at: expect.any(String), returned_by: 'user-1' }], updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('같은 품목 2줄', async () => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', baseOrder);
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-A', { item_name: '자재 A', sku_code: 'MAT-A', quantity: 2, safety_stock: 5 });

    const res = await runPost([{ name: '자재 A', qty: 2 }, { name: '자재 A', qty: 3 }]);
    expect(res.status).toBe(200);

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-A', data: { quantity: 7, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납', order_id: 'ORD-1', item_id: 'MAT-A', item_name: '자재 A', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 2, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 자재 반납 (ORD-1)', branch_uid: 'HQ' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납', order_id: 'ORD-1', item_id: 'MAT-A', item_name: '자재 A', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 3, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 자재 반납 (ORD-1)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { returned_materials: [{ name: '자재 A', qty: 2, returned_at: expect.any(String), returned_by: 'user-1' }, { name: '자재 A', qty: 3, returned_at: expect.any(String), returned_by: 'user-1' }], updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('없는 품목 신규', async () => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', baseOrder);

    const res = await runPost([{ name: '자재 A', qty: 4 }]);
    expect(res.status).toBe(200);

    expect(writes).toEqual([
      { op: 'set', path: 'Companies/COMP-A/Lists/WH-1/Items/mock-id', data: { item_name: '자재 A', quantity: 4, status: '부족', warehouse_id: 'WH-1', warehouse_name: '본사창고', company_code: 'COMP-A', sku_code: 'MAT-A', created_at: 'SENTINEL_TS', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납', order_id: 'ORD-1', item_id: 'mock-id', item_name: '자재 A', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 4, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 자재 반납 (ORD-1)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { returned_materials: [{ name: '자재 A', qty: 4, returned_at: expect.any(String), returned_by: 'user-1' }], updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('한도 초과 거절(쓰기 0)', async () => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', baseOrder);
    const res = await runPost([{ name: '자재 A', qty: 15 }]);
    expect(res.status).toBe(400);
    expect(writes).toEqual([]);
  });
});
