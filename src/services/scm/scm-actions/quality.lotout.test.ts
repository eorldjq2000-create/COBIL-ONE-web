import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { handleCreatePostReceiptReturn } from './quality';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('handleCreatePostReceiptReturn — LOT Out Tests (L0b-2)', () => {
  let writes: WriteOp[] = [];
  let docStore: Map<string, any>;
  let lotDocs: any[];
  let transaction: any;
  let adminDb: any;
  let companyRef: any;

  const makeDocRef = (path: string, id: string) => ({
    id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path,
    doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn(() => ({ path })),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    docStore = new Map();
    lotDocs = [];

    companyRef = {
      collection: (col: string) => makeColRef(`Companies/COMP-A/${col}`),
    };

    transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('InventoryLots')) {
          return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
        }
        if (ref.path?.includes('Inventory_Lists')) {
          return { exists: true, data: () => ({ is_deleted: false }) };
        }
        if (ref.path?.includes('PurchaseOrders') || ref.path?.includes('InboundOrders') || ref.path?.includes('JournalEntries')) {
          return { exists: false, empty: true, docs: [] };
        }
        const stored = docStore.get(ref.path);
        return { exists: stored !== undefined, id: ref.id, data: () => stored };
      }),
      set: vi.fn((ref: { path: string }, data: any) => {
        writes.push({ op: 'set', path: ref.path, data });
        docStore.set(ref.path, data);
      }),
      update: vi.fn((ref: { path: string }, data: any) => {
        writes.push({ op: 'update', path: ref.path, data });
        docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
      }),
    };

    adminDb = {
      collection: (col: string) => makeColRef(col),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
  });

  const sendReturn = (payload: any) => {
    return handleCreatePostReceiptReturn({
      payload: { warehouse_id: 'WH-1', item_id: 'ITEM-1', qty: 5, ...payload },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
      userData: { role: 'admin' },
    } as any);
  };

  it('조건 ①: 식품 LOT + inbound_id 지정 + 불일치 LOT 지정 시 409 LOT_RETURN_REF_MISMATCH', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '식품LOT', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20,
    });
    lotDocs = [{
      id: 'lot-other', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0,
      expiration_date: '2099-12-31', inbound_refs: [{ ref_id: 'OTHER-INBOUND' }],
    }];

    const res = await sendReturn({
      inbound_id: 'INB-TARGET',
      lots: [{ lot_id: 'lot-other', qty: 5 }],
    });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code || json.error).toContain('LOT_RETURN_REF_MISMATCH');
  });

  it('조건 ①: 식품 LOT + inbound_id 지정 + 매칭 LOT 지정 시 200 반품 성공', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '식품LOT', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20,
    });
    lotDocs = [{
      id: 'lot-target', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0,
      expiration_date: '2099-12-31', inbound_refs: [{ ref_id: 'INB-TARGET' }],
    }];

    const res = await sendReturn({
      inbound_id: 'INB-TARGET',
      lots: [{ lot_id: 'lot-target', qty: 5 }],
    });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-target') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('비LOT 품목 반품 → 200 정상 재고 감소', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '일반자재', quantity: 20 });

    const res = await sendReturn({});
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('Items/ITEM-1') && (w.data as any).quantity === 15)).toBe(true);
  });

  it('비LOT 품목 + lots 넘길 시 400 LOT_NOT_TRACKED 에러', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '일반자재', quantity: 20, lot_tracked: false,
    });

    const res = await sendReturn({ lots: [{ lot_id: 'lot-1', qty: 5 }] });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code || json.error).toContain('LOT_NOT_TRACKED');
  });

  it('비식품 LOT 품목 lots 미지정 → 200 가드 자동 차감', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '비식품LOT', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReturn({});
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('카운터 불일치 시 409 LOT_COUNTER_MISMATCH 에러 및 mark', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '비식품LOT', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReturn({});
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code || json.error).toContain('LOT_COUNTER_MISMATCH');
    expect(writes.some((w) => (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });
});
