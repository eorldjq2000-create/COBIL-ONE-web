import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), emitWebhook: vi.fn(),
}));

let itemDocData: Record<string, unknown> | null;
let lotDocs: any[];
let idempDocData: Record<string, unknown> | null;
let writes: WriteOp[];

interface WriteOp { op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown>; }

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') } }));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((d1?: string) => {
        if (colName === 'IdempotencyKeys') return { id: d1, path: `IdempotencyKeys/${d1}` };
        return {
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    doc: vi.fn((d3: string) => ({ id: d3, path: `${colName}/${d1}/${subCol}/${listId}/${leafCol}/${d3}` })),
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
            return {
              doc: vi.fn((docId?: string) => ({ id: docId || 'tx-mock-id', path: `${colName}/${d1}/${subCol}/${docId || 'tx-mock-id'}` })),
            };
          }),
        };
      }),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
      get: vi.fn(async (ref: any) => {
        const path = ref.path || ref._path || '';
        if (path.includes('IdempotencyKeys/')) return { exists: Boolean(idempDocData), data: () => idempDocData };
        if (path.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
        return { exists: Boolean(itemDocData), data: () => itemDocData || {} };
      }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      create: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'create', path: ref.path, data }); }),
    })),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/transactions — LOT Out Tests (L0b-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    itemDocData = null;
    idempDocData = null;
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', user_name: '테스터', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP-A', listId: 'list-1', item: { item_id: 'item-1', item_name: '테스트품목' },
        idempotencyKey: 'idemp-lot-1', ...body,
      }),
    }));

  it('필수 조건 ②: 식품 + LOT 선택 합 ≠ 감소량 → 409 LOT_SELECT_REQUIRED (쓰기 0)', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ type: 'OUT', qty: 5, lots: [{ lot_id: 'lot-1', qty: 3 }] });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_SELECT_REQUIRED');
    expect(writes).toEqual([]);
  });

  it('필수 조건 ②: 줄에 lot_unassigned_qty 포함 시 → 400 LOT_UNASSIGNED_NOT_ALLOWED', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    const res = await sendReq({ type: 'OUT', qty: 3, lot_unassigned_qty: 0 });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_UNASSIGNED_NOT_ALLOWED');
    expect(writes).toEqual([]);
  });

  it('비LOT 품목 감소 → 기존과 동일한 쓰기 수행', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '일반품목', lot_tracked: false, is_food: false };
    const res = await sendReq({ type: 'OUT', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1', data: { quantity: 7, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id', data: expect.objectContaining({ type: 'OUT', quantity: 3, prev_quantity: 10, next_quantity: 7 }) },
      { op: 'create', path: 'IdempotencyKeys/idemp-lot-1', data: { created_at: 'SENTINEL_TS', ttl: expect.any(Date) } },
    ]);
  });

  it('비식품 LOT 품목 lots 없이 감소 → 가드 자동 차감 통과', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '비식품LOT', lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ type: 'OUT', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
    expect(writes.some((w) => w.path.includes('LotMovements'))).toBe(true);
  });

  it('카운터 불일치 → 409 LOT_COUNTER_MISMATCH + 불일치 표시 1회', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '불일치품목', lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 4, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ type: 'OUT', qty: 2 });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_COUNTER_MISMATCH');
    expect(writes.some((w) => w.data && (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });

  it('식품 lots 합 = 감소량(직접 출고 DIRECT_OUT) → 통과 및 LotMovements 1건 기록', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '식품품목', is_food: true, lot_tracked: true, lot_assigned_qty: 10 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ type: 'OUT', qty: 4, lots: [{ lot_id: 'lot-1', qty: 4 }] });
    expect(res.status).toBe(200);
    const movements = writes.filter((w) => w.path.includes('LotMovements'));
    expect(movements).toHaveLength(1);
    expect(movements[0].data).toMatchObject({ lot_id: 'lot-1', qty: 4, is_food: true });
  });

  it('직접 입출고 같은 키·LOT만 다른 재요청 → 409 IDEMPOTENCY_KEY_REUSED', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: 'LOT품목', lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    lotDocs = [
      { id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 5, hold_qty: 0, expiration_date: '2099-12-31' },
      { id: 'lot-2', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 5, hold_qty: 0, expiration_date: '2099-12-31' },
    ];
    idempDocData = { request_hash: JSON.stringify([{ lot_id: 'lot-1', qty: 3 }]) };

    const res = await sendReq({ type: 'OUT', qty: 3, lots: [{ lot_id: 'lot-2', qty: 3 }] });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(writes).toEqual([]);
  });

  it('권한 없는 사용자 + 잘못된 qty(0·""·1.5·null) → 403·권한 읽기 1회', async () => {
    for (const badQty of [0, '', 1.5, null]) {
      vi.clearAllMocks();
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await sendReq({ qty: badQty });
      expect(res.status).toBe(403);
      expect(mocks.checkWritePermission).toHaveBeenCalledTimes(1);
      expect(writes).toEqual([]);
    }
  });

  it('비LOT 품목 + lots(OUT/IN) → 400 LOT_NOT_TRACKED (쓰기 0)', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '일반품목', lot_tracked: false, is_food: false };
    for (const t of ['OUT', 'IN']) {
      writes = [];
      const res = await sendReq({ type: t, qty: 3, lots: [{ lot_id: 'lot-1', qty: 3 }] });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('LOT_NOT_TRACKED');
      expect(writes).toEqual([]);
    }
  });
});

