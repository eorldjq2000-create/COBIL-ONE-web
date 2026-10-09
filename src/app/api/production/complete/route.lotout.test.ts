import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { executeProductionComplete } from './executeProductionComplete';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('executeProductionComplete — LOT Out Tests (L0b-2)', () => {
  let writes: WriteOp[] = [];
  let docStore: Map<string, any>;
  let lotDocs: Map<string, any[]>;
  let transaction: any;
  let mockDb: any;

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
    lotDocs = new Map();

    transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('InventoryLots')) {
          const lots = lotDocs.get('WH-1') || [];
          return { docs: lots.map((d) => ({ id: d.id, data: () => d })) };
        }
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
      set: vi.fn((ref: { path: string }, data: any) => {
        writes.push({ op: 'set', path: ref.path, data });
        docStore.set(ref.path, data);
      }),
      update: vi.fn((ref: { path: string }, data: any) => {
        writes.push({ op: 'update', path: ref.path, data });
        docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
      }),
    };

    mockDb = {
      collection: (col: string) => makeColRef(col),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
  });

  const baseOrder = {
    status: 'IN_PROGRESS', planned_qty: 10, warehouse_id: 'WH-1', warehouse_name: '본사창고',
    product_name: '완제품 P', product_code: 'PRD-P', branch_uid: 'HQ',
    required_materials: [{ name: '원자재 1', sku_code: 'MAT-1', required_qty: 5 }],
  };

  const runExec = (orderData: any, material_lots?: any) => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', orderData);
    return executeProductionComplete({
      db: mockDb, targetCompanyCode: 'COMP-A', orderId: 'ORD-1',
      idempotencyKey: 'KEY-1', orderData, whId: 'WH-1', verifiedUid: 'user-1',
      good_qty: 10, defect_qty: 0, actorBranchUid: 'HQ', material_lots, actorRole: 'admin',
    });
  };

  it('비LOT 자재 투입 → 일반 재고 차감 정상 수행', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    await runExec(baseOrder);
    expect(writes.some((w) => w.path.includes('Items/MAT-1') && (w.data as any).quantity === 15)).toBe(true);
  });

  it('비LOT 자재 + lots 넘길 시 400 LOT_NOT_TRACKED 에러', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20, lot_tracked: false });

    await expect(runExec(baseOrder, [{ item_id: 'MAT-1', lots: [{ lot_id: 'lot-1', qty: 5 }] }]))
      .rejects.toMatchObject({ code: 'LOT_NOT_TRACKED' });
  });

  it('비식품 LOT 자재 lots 미지정 → 가드 자동 차감', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', {
      item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20,
    });
    lotDocs.set('WH-1', [{
      id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31',
    }]);

    await runExec(baseOrder);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('식품 LOT 자재 Σconsumes = d 일 때 통과', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', {
      item_name: '식품자재 1', sku_code: 'MAT-1', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20,
    });
    lotDocs.set('WH-1', [{
      id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31',
    }]);

    await runExec(baseOrder, [{ item_id: 'MAT-1', lots: [{ lot_id: 'lot-1', qty: 5 }] }]);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('식품 LOT 자재 선택 부족 시 409 LOT_SELECT_REQUIRED 에러', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', {
      item_name: '식품자재 1', sku_code: 'MAT-1', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20,
    });
    lotDocs.set('WH-1', [{
      id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31',
    }]);

    await expect(runExec(baseOrder, [{ item_id: 'MAT-1', lots: [{ lot_id: 'lot-1', qty: 3 }] }]))
      .rejects.toMatchObject({ code: 'LOT_SELECT_REQUIRED' });
  });

  it('카운터 불일치 시 409 LOT_COUNTER_MISMATCH 에러 및 mark', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', {
      item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20,
    });
    lotDocs.set('WH-1', [{
      id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31',
    }]);

    await expect(runExec(baseOrder)).rejects.toMatchObject({ code: 'LOT_COUNTER_MISMATCH' });
    expect(writes.some((w) => (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });
});
