import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(),
}));

let itemDocData: Record<string, unknown> | null;
let lotDocs: any[];
let writes: WriteOp[];

interface WriteOp { op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown>; }

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') } }));

import { POST } from './route';

describe('POST /api/warehouse/barcode — LOT Out Tests (L0b-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    itemDocData = null;
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', user_name: '테스터', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const adminDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((d1?: string) => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    doc: vi.fn((itemId: string) => ({
                      path: `${colName}/${d1}/${subCol}/${listId}/${leafCol}/${itemId}`,
                      collection: vi.fn(() => ({
                        doc: vi.fn((sId: string) => ({ path: `${colName}/${d1}/${subCol}/${listId}/${leafCol}/${itemId}/Serials/${sId}` })),
                        limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                      })),
                    })),
                  })),
                })),
              };
            }
            if (subCol === 'InventoryLots') {
              return {
                doc: vi.fn((lotId: string) => ({ id: lotId, path: `${colName}/${d1}/${subCol}/${lotId}` })),
                where: vi.fn().mockReturnThis(), limit: vi.fn(() => ({ _path: `${colName}/${d1}/${subCol}` })),
              };
            }
            return { doc: vi.fn((id?: string) => ({ id: id || 'tx-mock-id', path: `${colName}/${d1}/${subCol}/${id || 'tx-mock-id'}` })) };
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (ref: any) => {
          const path = ref.path || ref._path || '';
          if (ref?.empty !== undefined || ref?._isQuery || path.includes('Serials')) return { empty: true, size: 0, docs: [] };
          if (path.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
          return { exists: Boolean(itemDocData), data: () => itemDocData || {} };
        }),
        update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
        set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ listId: 'list-1', scannedItem: { id: 'item-1', item_name: '바코드품목' }, qty: 3, ...body }),
    }));

  it('필수 조건 ②: 식품 + LOT 선택 합 ≠ 감소량 → 409 LOT_SELECT_REQUIRED (쓰기 0)', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ actionType: 'subtract', qty: 5, lots: [{ lot_id: 'lot-1', qty: 3 }] });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_SELECT_REQUIRED');
    expect(writes).toEqual([]);
  });

  it('필수 조건 ②: 줄에 lot_unassigned_qty 포함 시 → 400 LOT_UNASSIGNED_NOT_ALLOWED', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    const res = await sendReq({ actionType: 'subtract', qty: 3, lot_unassigned_qty: 0 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_UNASSIGNED_NOT_ALLOWED');
    expect(writes).toEqual([]);
  });

  it('비LOT 품목 감소 → 기존과 동일한 쓰기 수행', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '일반품목', lot_tracked: false, is_food: false };
    const res = await sendReq({ actionType: 'subtract', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 7, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id', data: expect.objectContaining({ type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7 }) },
    ]);
  });

  it('비식품 LOT 품목 lots 없이 감소 → 가드 자동 차감 통과', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '비식품LOT', lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ actionType: 'subtract', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
    expect(writes.some((w) => w.path.includes('LotMovements'))).toBe(true);
  });

  it('카운터 불일치 → 409 LOT_COUNTER_MISMATCH + 불일치 표시 1회', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '불일치품목', lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 4, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ actionType: 'subtract', qty: 2 });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_COUNTER_MISMATCH');
    expect(writes.some((w) => w.data && (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });

  it('식품 lots 합 = 감소량(바코드 빼기 BARCODE_OUT) → 통과 및 LotMovements 1건 기록', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ actionType: 'subtract', qty: 4, lots: [{ lot_id: 'lot-1', qty: 4 }] });
    expect(res.status).toBe(200);
    const movements = writes.filter((w) => w.path.includes('LotMovements'));
    expect(movements).toHaveLength(1);
    expect(movements[0].data).toMatchObject({ type: 'OUT_DIRECT', lot_id: 'lot-1', qty: 4, is_food: true });
  });

  it('비LOT 품목 + lots(subtract/add) → 400 LOT_NOT_TRACKED (쓰기 0)', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '일반품목', lot_tracked: false, is_food: false };
    for (const act of ['subtract', 'add']) {
      writes = [];
      const res = await sendReq({ actionType: act, qty: 3, lots: [{ lot_id: 'lot-1', qty: 3 }] });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('LOT_NOT_TRACKED');
      expect(writes).toEqual([]);
    }
  });
});

