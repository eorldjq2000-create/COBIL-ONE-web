import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeProductionComplete } from './executeProductionComplete';
import { Firestore } from 'firebase-admin/firestore';

describe('executeProductionComplete - SKU matching logic (route.sku.test.ts)', () => {
  let transactionUpdates: Array<{ refId: string; data: Record<string, unknown> }>;
  let transactionSets: Array<{ path: string; data: Record<string, unknown> }>;

  beforeEach(() => {
    vi.clearAllMocks();
    transactionUpdates = [];
    transactionSets = [];
  });

  const setupMockDb = (params: {
    orderData: Record<string, unknown>;
    inventoryItems: Array<{ id: string; item_name?: string; sku_code?: string; quantity?: number }>;
  }) => {
    const mockOrderSnap = {
      exists: true,
      data: () => params.orderData,
    };

    const mockIdempSnap = {
      exists: false,
    };

    const mockInvDocs = params.inventoryItems.map((inv) => ({
      id: inv.id,
      data: () => inv,
    }));

    const mockInvSnap = {
      docs: mockInvDocs,
    };

    const transaction = {
      get: vi.fn(async (ref: { path: string }) => {
        if (ref.path.includes('IdempotentKeys')) return mockIdempSnap;
        if (ref.path.includes('ProductionOrders')) return mockOrderSnap;
        if (ref.path.includes('Items')) return mockInvSnap;
        return { exists: false, data: () => ({}) };
      }),
      update: vi.fn((ref: { id?: string; path?: string }, data: Record<string, unknown>) => {
        transactionUpdates.push({ refId: ref.id || ref.path || '', data });
      }),
      set: vi.fn((ref: { path?: string }, data: Record<string, unknown>) => {
        transactionSets.push({ path: ref.path || '', data });
      }),
    };

    const makeDocMock = (docPath: string) => ({
      id: docPath.split('/').pop() || '',
      path: docPath,
      collection: (subColl: string) => makeCollMock(`${docPath}/${subColl}`),
    });

    const makeCollMock = (collPath: string) => ({
      path: collPath,
      doc: (docId?: string) => makeDocMock(`${collPath}/${docId || 'auto-id'}`),
    });

    const db = {
      collection: (coll: string) => makeCollMock(coll),
      runTransaction: vi.fn(async (cb: (tx: typeof transaction) => Promise<unknown>) => {
        return await cb(transaction);
      }),
    } as unknown as Firestore;

    return { db, transaction };
  };

  it('SKU가 일치하면 품목명이 달라도 해당 자재 재고를 차감한다', async () => {
    const { db } = setupMockDb({
      orderData: {
        product_name: '테스트 완제품',
        warehouse_id: 'WH-01',
        planned_qty: 1,
        status: 'IN_PROGRESS',
        required_materials: [
          { name: '자재 명칭 A', sku_code: 'MAT-SKU-001', required_qty: 5 },
        ],
      },
      inventoryItems: [
        { id: 'inv-item-1', item_name: '오래된 다른 자재명', sku_code: 'MAT-SKU-001', quantity: 20 },
        { id: 'inv-prod-1', item_name: '테스트 완제품', quantity: 0 },
      ],
    });

    await executeProductionComplete({
      db,
      targetCompanyCode: 'COMP-A',
      orderId: 'ORD-01',
      idempotencyKey: 'idemp-01',
      orderData: {},
      whId: 'WH-01',
      verifiedUid: 'user-1',
      good_qty: 1,
      defect_qty: 0,
    });

    const matUpdate = transactionUpdates.find((u) => u.refId === 'inv-item-1');
    expect(matUpdate).toBeDefined();
    expect(matUpdate?.data.quantity).toBe(15);
  });

  it('지시서에 SKU가 지정되었으나 창고에서 찾을 수 없으면 실패하고 쓰기를 수행하지 않는다 (0 쓰기)', async () => {
    const { db, transaction } = setupMockDb({
      orderData: {
        product_name: '테스트 완제품',
        warehouse_id: 'WH-01',
        planned_qty: 1,
        status: 'IN_PROGRESS',
        required_materials: [
          { name: '강판 원자재', sku_code: 'MAT-NOT-FOUND', required_qty: 2 },
        ],
      },
      inventoryItems: [
        { id: 'inv-item-wrong', item_name: '강판 원자재', sku_code: 'MAT-OTHER', quantity: 50 },
      ],
    });

    await expect(
      executeProductionComplete({
        db,
        targetCompanyCode: 'COMP-A',
        orderId: 'ORD-02',
        idempotencyKey: 'idemp-02',
        orderData: {},
        whId: 'WH-01',
        verifiedUid: 'user-1',
        good_qty: 1,
      })
    ).rejects.toThrowError(/강판 원자재/);

    expect(transaction.update).not.toHaveBeenCalled();
    expect(transactionUpdates).toHaveLength(0);
  });

  it('SKU가 없는 레거시 지시서는 이름으로 자재를 찾아 정상 차감한다 (하위 호환)', async () => {
    const { db } = setupMockDb({
      orderData: {
        product_name: '레거시 완제품',
        warehouse_id: 'WH-01',
        planned_qty: 2,
        status: 'IN_PROGRESS',
        required_materials: [
          { name: '레거시 볼트', required_qty: 6 },
        ],
      },
      inventoryItems: [
        { id: 'inv-bolt-1', item_name: '레거시 볼트', quantity: 30 },
        { id: 'inv-prod-legacy', item_name: '레거시 완제품', quantity: 5 },
      ],
    });

    await executeProductionComplete({
      db,
      targetCompanyCode: 'COMP-A',
      orderId: 'ORD-03',
      idempotencyKey: 'idemp-03',
      orderData: {},
      whId: 'WH-01',
      verifiedUid: 'user-1',
      good_qty: 2,
    });

    const boltUpdate = transactionUpdates.find((u) => u.refId === 'inv-bolt-1');
    expect(boltUpdate).toBeDefined();
    expect(boltUpdate?.data.quantity).toBe(24);
  });
});
