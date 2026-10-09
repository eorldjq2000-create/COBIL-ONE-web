import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeProductionComplete } from './executeProductionComplete';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

describe('productionLotInbound unit tests (L3b)', () => {
  const cc = 'COMP_TEST', whId = 'WH_1';
  let writes: Array<{ op: string; path: string; data: any }> = [];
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
          const stored = docStore.get(ref.path);
          if (stored !== undefined) return { exists: true, id: ref.id, data: () => stored };
          const lots = lotDocs.get(whId) || [];
          return { docs: lots.map((d) => ({ id: d.id, data: () => d })) };
        }
        if (ref.path?.endsWith(`Lists/${whId}/Items`) || ref.path === `Companies/${cc}/Lists/${whId}/Items`) {
          const docs: any[] = [];
          for (const [k, v] of docStore.entries()) {
            if (k.startsWith(`Companies/${cc}/Lists/${whId}/Items/`)) {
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
    status: 'IN_PROGRESS', planned_qty: 10, warehouse_id: whId, warehouse_name: '본사창고',
    product_name: '완제품 P', product_code: 'PRD-P', branch_uid: 'HQ',
    required_materials: [{ name: '원자재 1', sku_code: 'MAT-1', required_qty: 5 }],
  };

  const runExec = (orderData: any, product_lots?: any[], material_lots?: any) => {
    docStore.set(`Companies/${cc}/ProductionOrders/ORD-1`, orderData);
    return executeProductionComplete({
      db: mockDb, targetCompanyCode: cc, orderId: 'ORD-1',
      idempotencyKey: 'KEY-1', orderData, whId, verifiedUid: 'user-1',
      good_qty: 10, defect_qty: 0, actorBranchUid: 'HQ', material_lots, product_lots, actorRole: 'admin',
    });
  };

  it('완제품 LOT 품목 + product_lots 2줄 -> V2 문서 2개, IN 이동 2건, lot_assigned_qty +양품 수량', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0, lot_tracked: true, lot_assigned_qty: 0,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });
    lotDocs.set(whId, []);

    const res = await runExec(baseOrder, [
      { lot_number: 'LOT-P1', qty: 6, expiration_date: '2027-12-31' },
      { lot_number: 'LOT-P2', qty: 4, expiration_date: '2027-12-31' },
    ]);

    expect(res.lots_created).toHaveLength(2);
    expect(res.lot_unassigned_inbound).toBeUndefined();

    const lotWrites = writes.filter((w) => w.path.includes('InventoryLots') && w.data.lot_scheme === 'V2');
    expect(lotWrites).toHaveLength(2);
    expect(lotWrites[0].data.inbound_kind).toBe('PRODUCTION');
    expect(lotWrites[0].data.inbound_refs[0].kind).toBe('PRODUCTION');

    const movWrites = writes.filter((w) => w.path.includes('LotMovements') && w.data.type === 'IN');
    expect(movWrites).toHaveLength(2);
    expect(movWrites[0].data.purpose).toBe('INBOUND');

    const itemUpdate = writes.find((w) => w.path.includes('Items/PRD-P'));
    expect(itemUpdate?.data.lot_assigned_qty).toBe(10);
  });

  it('합 != 양품 -> 400 및 쓰기 0', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0, lot_tracked: true, lot_assigned_qty: 0,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    await expect(runExec(baseOrder, [{ lot_number: 'LOT-P1', qty: 6, expiration_date: '2027-12-31' }]))
      .rejects.toMatchObject({ code: 'LOT_QTY_MISMATCH', status: 400 });
    expect(writes).toHaveLength(0);
  });

  it('식품 기한 빈칸 -> 400 및 쓰기 0', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0, lot_tracked: true, is_food: true, lot_assigned_qty: 0,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    await expect(runExec(baseOrder, [{ lot_number: 'LOT-P1', qty: 10 }]))
      .rejects.toMatchObject({ code: 'FOOD_EXPIRY_REQUIRED', status: 400 });
    expect(writes).toHaveLength(0);
  });

  it('LOT 품목 아님 + product_lots -> 400 LOT_NOT_TRACKED 및 쓰기 0', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0, lot_tracked: false,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    await expect(runExec(baseOrder, [{ lot_number: 'LOT-P1', qty: 10, expiration_date: '2027-12-31' }]))
      .rejects.toMatchObject({ code: 'LOT_NOT_TRACKED', status: 400 });
    expect(writes).toHaveLength(0);
  });

  it('신규 품목 경로 + product_lots -> 400 LOT_NOT_TRACKED 및 쓰기 0', async () => {
    // PRD-P 품목 미생성 상태
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    await expect(runExec(baseOrder, [{ lot_number: 'LOT-P1', qty: 10, expiration_date: '2027-12-31' }]))
      .rejects.toMatchObject({ code: 'LOT_NOT_TRACKED', status: 400 });
    expect(writes).toHaveLength(0);
  });

  it('LOT 품목 + product_lots 없음 -> lot_unassigned_inbound true 및 LOT 쓰기 0', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 0, lot_tracked: true, lot_assigned_qty: 0,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });

    const res = await runExec(baseOrder, []);
    expect(res.lot_unassigned_inbound).toBe(true);
    expect(res.lots_created).toBeUndefined();

    const lotWrites = writes.filter((w) => w.path.includes('InventoryLots') || w.path.includes('LotMovements'));
    expect(lotWrites).toHaveLength(0);
  });

  it('카운터 불일치 품목 + product_lots -> 409 LOT_COUNTER_MISMATCH', async () => {
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/PRD-P`, {
      item_name: '완제품 P', sku_code: 'PRD-P', quantity: 20, lot_tracked: true, lot_assigned_qty: 20,
    });
    docStore.set(`Companies/${cc}/Lists/${whId}/Items/MAT-1`, { item_name: '원자재 1', sku_code: 'MAT-1', quantity: 20 });
    lotDocs.set(whId, [{
      id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0,
    }]);

    await expect(runExec(baseOrder, [{ lot_number: 'LOT-P1', qty: 10, expiration_date: '2027-12-31' }]))
      .rejects.toMatchObject({ code: 'LOT_COUNTER_MISMATCH', status: 409 });
  });
});
