import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((val: number) => ({ __increment: val })),
  },
}));

import { executeAutoGoodsReceipt, AutoGoodsReceiptInput } from './autoGoodsReceipt';

describe('autoGoodsReceipt moving average & strict read-before-write', () => {
  let hasWritten = false;
  let poData: any;
  let poItemData: any;
  let warehouseItemData: any;
  let writes: { type: string; ref: string; data: any }[];

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    poData = { status: 'APPROVED', auto_received: false, received_items: {} };
    poItemData = { price: 2000 };
    warehouseItemData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    writes = [];

    const mockAdminDb = {
      doc: vi.fn((path: string) => ({ path })),
      collection: vi.fn((colPath: string) => ({
        doc: vi.fn(() => ({ path: `${colPath}/mock-inbound-id` })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockImplementation(async (docRef: any) => {
            if (hasWritten) {
              throw new Error('Firestore transactions require all reads to be executed before all writes.');
            }
            const p = docRef.path || '';
            if (p.includes('/Items/')) {
              if (p.includes('PurchaseOrders')) {
                return poItemData ? { exists: true, data: () => poItemData } : { exists: false, data: () => ({}) };
              }
              return warehouseItemData ? { exists: true, data: () => warehouseItemData } : { exists: false, data: () => ({}) };
            }
            if (p.includes('PurchaseOrders')) {
              return poData ? { exists: true, data: () => poData } : { exists: false, data: () => ({}) };
            }
            return { exists: false, data: () => ({}) };
          }),
          set: vi.fn((ref: any, data: any) => {
            hasWritten = true;
            writes.push({ type: 'set', ref: ref.path || '', data });
            if (ref.path?.includes('PurchaseOrders')) {
              poData = {
                ...poData,
                ...data,
                received_items: {
                  ...(poData?.received_items || {}),
                  ...(data?.received_items || {}),
                },
              };
            }
          }),
          update: vi.fn((ref: any, data: any) => {
            hasWritten = true;
            writes.push({ type: 'update', ref: ref.path || '', data });
          }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
  });

  const sampleInput: AutoGoodsReceiptInput = {
    purchaseOrderId: 'PO-20261007-001',
    itemId: 'ITEM-1',
    itemName: '부품A',
    orderQuantity: 10,
    warehouseId: 'WH-MAIN',
    courierCode: 'CJ',
    invoiceNo: '1234567890',
    deliveryLevel: 4,
  };

  it('increment 사용 0(update 값이 숫자)', async () => {
    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(res.isInventoryUpdated).toBe(true);
    const itemUpdate = writes.find((w) => w.type === 'update' && w.ref.includes('Lists'));
    expect(itemUpdate).toBeDefined();
    expect(typeof itemUpdate?.data.quantity).toBe('number');
    expect(itemUpdate?.data.quantity).toBe(20);
    expect(itemUpdate?.data.quantity).not.toHaveProperty('__increment');
  });

  it('PO 품목 단가로 평균 갱신', async () => {
    warehouseItemData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    poItemData = { price: 2000 };
    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(res.isInventoryUpdated).toBe(true);
    const itemUpdate = writes.find((w) => w.type === 'update' && w.ref.includes('Lists'));
    expect(itemUpdate?.data.quantity).toBe(20);
    expect(itemUpdate?.data.moving_average_cost).toBe(1500);
    expect(itemUpdate?.data.status).toBe('정상');
  });

  it('PO 품목 문서 없음 → 평균 키 없음', async () => {
    poItemData = null; // PO Item 문서 미존재
    warehouseItemData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(res.isInventoryUpdated).toBe(true);
    const itemUpdate = writes.find((w) => w.type === 'update' && w.ref.includes('Lists'));
    expect(itemUpdate?.data.quantity).toBe(20);
    expect(itemUpdate?.data.status).toBe('정상');
    expect(itemUpdate?.data).not.toHaveProperty('moving_average_cost');
  });

  it('같은 건 재호출 → 쓰기 0', async () => {
    const firstRes = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(firstRes.isInventoryUpdated).toBe(true);
    const writesCount = writes.length;
    expect(writesCount).toBeGreaterThan(0);

    hasWritten = false;
    const secondRes = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(secondRes.alreadyReceived).toBe(true);
    expect(secondRes.isInventoryUpdated).toBe(false);
    expect(writes.length).toBe(writesCount);
  });

  it('get 이 모든 쓰기보다 먼저', async () => {
    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(res.isInventoryUpdated).toBe(true);
    expect(hasWritten).toBe(true);
  });
});
