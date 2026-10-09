import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(), emitWebhook: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') } }));

import { POST } from './route';

interface WriteOp { op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown>; }

describe('POST /api/inventory/stock-adjust — LOT Out Tests (L0b-1)', () => {
  let itemDocData: Record<string, unknown>;
  let lotDocs: any[];
  let writes: WriteOp[];

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', user_name: '테스터', role: 'admin' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    const adminDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((cc: string) => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    doc: vi.fn((itemId: string) => ({ path: `${colName}/${cc}/${subCol}/${listId}/${leafCol}/${itemId}` })),
                    where: vi.fn(() => ({ limit: vi.fn(() => ({ _path: `${colName}/${cc}/${subCol}/${listId}/${leafCol}` })) })),
                  })),
                })),
              };
            }
            if (subCol === 'InventoryLots') {
              return {
                doc: vi.fn((lotId: string) => ({ id: lotId, path: `${colName}/${cc}/${subCol}/${lotId}` })),
                where: vi.fn().mockReturnThis(),
                limit: vi.fn(() => ({ _path: `${colName}/${cc}/${subCol}` })),
              };
            }
            return { doc: vi.fn((id?: string) => ({ id: id || 'tx-mock-id', path: `${colName}/${cc}/${subCol}/${id || 'tx-mock-id'}` })) };
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (target: any) => {
          if (target?._path?.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
          return {
            empty: false, exists: Boolean(itemDocData), data: () => itemDocData,
            docs: [{ id: 'item-1', ref: { path: 'Companies/COMP-A/Lists/list-1/Items/item-1' }, data: () => itemDocData }],
          };
        }),
        update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
        set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/stock-adjust', { method: 'POST', body: JSON.stringify(body) }));

  it('필수 조건 ①: 재고 조정 라우트는 approval을 넘기지 않으므로 식품 감소 요청은 409 LOT_FOOD_APPROVAL_REQUIRED (쓰기 0)', async () => {
    itemDocData = { item_name: '식품자재', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5, is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ listId: 'list-1', materialCode: 'FOOD-01', qty: 3, type: 'OUT', lots: [{ lot_id: 'lot-1', qty: 3 }] });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_FOOD_APPROVAL_REQUIRED');
    expect(writes).toEqual([]);
  });

  it('필수 조건 ②: 식품 + LOT 선택 합 ≠ 감소량 → 409 LOT_SELECT_REQUIRED (쓰기 0)', async () => {
    itemDocData = { item_name: '식품자재', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5, is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ listId: 'list-1', materialCode: 'FOOD-01', qty: 5, type: 'OUT', lots: [{ lot_id: 'lot-1', qty: 3 }] });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_SELECT_REQUIRED');
    expect(writes).toEqual([]);
  });

  it('필수 조건 ②: 줄에 lot_unassigned_qty 포함 시 → 400 LOT_UNASSIGNED_NOT_ALLOWED', async () => {
    itemDocData = { item_name: '식품자재', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5, is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'FOOD-01', qty: 3, type: 'OUT', lot_unassigned_qty: 0 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_UNASSIGNED_NOT_ALLOWED');
    expect(writes).toEqual([]);
  });

  it('비LOT 품목 감소 → 기존과 동일한 쓰기 수행', async () => {
    itemDocData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 10, safety_stock: 5 };
    const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 3, type: 'OUT' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 7, status: '정상', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'item-1', item_name: '일반자재', list_id: 'list-1',
          type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '테스터',
          memo: '모바일 현장 입출고', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('비식품 LOT 품목 lots 없이 감소 → 가드 자동 차감 통과', async () => {
    itemDocData = { item_name: '비식품LOT자재', sku_code: 'LOT-01', quantity: 10, safety_stock: 5, lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ listId: 'list-1', materialCode: 'LOT-01', qty: 3, type: 'OUT' });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
    expect(writes.some((w) => w.path.includes('LotMovements'))).toBe(true);
  });

  it('카운터 불일치 → 409 LOT_COUNTER_MISMATCH + 불일치 표시 1회', async () => {
    itemDocData = { item_name: '불일치자재', sku_code: 'LOT-MISMATCH', quantity: 10, safety_stock: 5, lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 5, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ listId: 'list-1', materialCode: 'LOT-MISMATCH', qty: 2, type: 'OUT' });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_COUNTER_MISMATCH');
    expect(writes.some((w) => w.data && (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });

  it('비LOT 품목 + lots(OUT/IN) → 400 LOT_NOT_TRACKED (쓰기 0)', async () => {
    itemDocData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 10, safety_stock: 5, lot_tracked: false, is_food: false };
    for (const t of ['OUT', 'IN']) {
      writes = [];
      const res = await sendReq({ listId: 'list-1', materialCode: 'MAT-01', qty: 3, type: t, lots: [{ lot_id: 'lot-1', qty: 3 }] });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('LOT_NOT_TRACKED');
      expect(writes).toEqual([]);
    }
  });
});

