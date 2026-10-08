import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') },
}));

import { POST } from './route';

interface WriteOp {
  op: 'update' | 'set' | 'create';
  path: string;
  data: Record<string, unknown>;
}

describe('POST /api/inventory/stock-adjust — Golden Tests', () => {
  let itemDocData: Record<string, unknown>;
  let writes: WriteOp[];

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const adminDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((company_code: string) => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    where: vi.fn(() => ({
                      limit: vi.fn(() => ({ _path: `${colName}/${company_code}/${subCol}/${listId}/${leafCol}` })),
                    })),
                  })),
                })),
              };
            }
            return {
              doc: vi.fn((docId?: string) => ({
                id: docId || 'tx-mock-id',
                path: `${colName}/${company_code}/${subCol}/${docId || 'tx-mock-id'}`,
              })),
            };
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async () => ({ empty: false, docs: [{ id: 'item-1', ref: { path: 'Companies/COMP-A/Lists/list-1/Items/item-1' }, data: () => itemDocData }] })),
        update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
        set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/stock-adjust', { method: 'POST', body: JSON.stringify(body) }));

  it('입고 +5 (재고 10, 안전 8)', async () => {
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 10, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 15, status: '정상', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '자재A', list_id: 'list-1',
          type: 'IN', quantity: 5, previous_quantity: 10, new_quantity: 15,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('출고 −3 (재고 10, 안전 8 → 알람 교차)', async () => {
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 10, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 3, type: 'OUT' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 7, status: '부족', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '자재A', list_id: 'list-1',
          type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
          alarm_message: '자재A 재고 부족: 7개 (안전재고 8개)', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('품절 교차 (재고 2 → 0)', async () => {
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 2, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 2, type: 'OUT' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 0, status: '품절', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '자재A', list_id: 'list-1',
          type: 'OUT', quantity: 2, previous_quantity: 2, new_quantity: 0,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
          alarm_message: '자재A 품절', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('음수 허용 (override + reason)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'master' },
    });
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 2, safety_stock: 8 };
    const res = await sendReq({
      listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'OUT',
      allow_negative: true, reason_code: 'DAMAGE',
    });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: -3, status: '품절', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '자재A', list_id: 'list-1',
          type: 'OUT', quantity: 5, previous_quantity: 2, new_quantity: -3,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
          alarm_message: '자재A 품절', reason_code: 'DAMAGE', negative_override: true,
          branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('보류 있는 품목 가용 초과 출고 → 거절·쓰기 0', async () => {
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 10, qc_hold_qty: 5, safety_stock: 8 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 8, type: 'OUT' });
    expect(res.status).toBe(409);
    expect(writes).toEqual([]);
  });

  it('안전재고 없음 (→10 기본)', async () => {
    itemDocData = { item_name: '자재A', sku_code: 'MAT-01', quantity: 12 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 3, type: 'OUT' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 9, status: '부족', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '자재A', list_id: 'list-1',
          type: 'OUT', quantity: 3, previous_quantity: 12, new_quantity: 9,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
          alarm_message: '자재A 재고 부족: 9개 (안전재고 10개)', branch_uid: 'HQ',
        },
      },
    ]);
  });
});
