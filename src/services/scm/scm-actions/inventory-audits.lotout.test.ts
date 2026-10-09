import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { handleAuditInventory } from './inventory-audits';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('handleAuditInventory — LOT Out Tests (L0b-2)', () => {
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
      collection: (col: string) => ({
        doc: (id = 'doc-id') => {
          if (col === 'Lists') {
            return {
              collection: (leaf: string) => ({
                doc: (leafId: string) => makeDocRef(`Companies/COMP-A/Lists/${id}/${leaf}/${leafId}`, leafId),
              }),
            };
          }
          return makeDocRef(`Companies/COMP-A/${col}/${id}`, id);
        },
      }),
    };

    transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('InventoryLots')) {
          return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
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

  const sendAudit = (items: any[]) => {
    return handleAuditInventory({
      payload: { auditData: { memo: '테스트 실사' }, items },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    });
  };

  it('비LOT 품목 실사 감모 → 정상 재고 감소', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '일반품목', quantity: 10, price: 1000 });
    const res = await sendAudit([{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7 }]);
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('Items/ITEM-1') && (w.data as any).quantity === 7)).toBe(true);
  });

  it('비LOT 품목 + lots 넘길 시 400 LOT_NOT_TRACKED 에러', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '일반품목', quantity: 10, price: 1000, lot_tracked: false,
    });
    await expect(sendAudit([{
      item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7, lots: [{ lot_id: 'lot-1', qty: 3 }],
    }])).rejects.toMatchObject({ code: 'LOT_NOT_TRACKED' });
  });

  it('비식품 LOT 품목 실사 감모 lots 미지정 → 가드 자동 차감', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: 'LOT품목', quantity: 10, price: 1000, lot_tracked: true, is_food: false, lot_assigned_qty: 10,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendAudit([{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7 }]);
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
  });

  it('식품 LOT 품목 실사 감모 lots 합 = diff → 정상 차감', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '식품LOT품목', quantity: 10, price: 1000, lot_tracked: true, is_food: true, lot_assigned_qty: 10,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendAudit([{
      item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7, lots: [{ lot_id: 'lot-1', qty: 3 }],
    }]);
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
  });

  it('식품 LOT 품목 실사 감모 lots 미지정 / 불일치 시 409 LOT_SELECT_REQUIRED', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '식품LOT품목', quantity: 10, price: 1000, lot_tracked: true, is_food: true, lot_assigned_qty: 10,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    await expect(sendAudit([{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7 }]))
      .rejects.toMatchObject({ code: 'LOT_SELECT_REQUIRED' });
  });

  it('카운터 불일치 시 409 LOT_COUNTER_MISMATCH 에러 및 mark', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '불일치품목', quantity: 10, price: 1000, lot_tracked: true, is_food: false, lot_assigned_qty: 10,
    });
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 5, hold_qty: 0, expiration_date: '2099-12-31' }];

    await expect(sendAudit([{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 7 }]))
      .rejects.toMatchObject({ code: 'LOT_COUNTER_MISMATCH' });
    expect(writes.some((w) => (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });

  it('실사 수량 증가(잉여) 시 LOT 차감 없이 증가 반영', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', {
      item_name: '잉여품목', quantity: 5, price: 1000, lot_tracked: true, is_food: true, lot_assigned_qty: 5,
    });
    const res = await sendAudit([{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 8 }]);
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('Items/ITEM-1') && (w.data as any).quantity === 8)).toBe(true);
    expect(writes.some((w) => w.path.includes('InventoryLots'))).toBe(false);
  });
});
