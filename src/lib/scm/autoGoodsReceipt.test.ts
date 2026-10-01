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

describe('executeAutoGoodsReceipt', () => {
  let poData: any;
  let masterItemData: any;
  let warehouseItemData: any;
  let writes: { type: string; ref: string; data: any }[];

  beforeEach(() => {
    vi.clearAllMocks();

    poData = { status: 'SUBMITTED', auto_received: false, received_items: {} };
    masterItemData = { quantity: 50, available_stock: 50 };
    warehouseItemData = { quantity: 20 };
    writes = [];

    const mockAdminDb = {
      doc: vi.fn((path: string) => ({
        path,
        get: vi.fn().mockImplementation(async () => {
          if (path.includes('PurchaseOrders')) return poData ? { exists: true, data: () => poData } : { exists: false, data: () => ({}) };
          if (path.includes('Master_Items')) return masterItemData ? { exists: true, data: () => masterItemData } : { exists: false, data: () => ({}) };
          if (path.includes('Items')) return warehouseItemData ? { exists: true, data: () => warehouseItemData } : { exists: false, data: () => ({}) };
          return { exists: false, data: () => ({}) };
        }),
      })),
      collection: vi.fn((colPath: string) => ({
        doc: vi.fn(() => ({
          path: `${colPath}/mock-inbound-id`,
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockImplementation(async (docRef: any) => {
            const p = docRef.path || '';
            if (p.includes('PurchaseOrders')) return poData ? { exists: true, data: () => poData } : { exists: false, data: () => ({}) };
            if (p.includes('Master_Items')) return masterItemData ? { exists: true, data: () => masterItemData } : { exists: false, data: () => ({}) };
            if (p.includes('Items')) return warehouseItemData ? { exists: true, data: () => warehouseItemData } : { exists: false, data: () => ({}) };
            return { exists: false, data: () => ({}) };
          }),
          set: vi.fn((ref: any, data: any) => {
            writes.push({ type: 'set', ref: ref.path || 'unknown', data });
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
            writes.push({ type: 'update', ref: ref.path || 'unknown', data });
          }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
  });

  const sampleInput: AutoGoodsReceiptInput = {
    purchaseOrderId: 'PO-20260925-001',
    itemId: 'ITEM-STEEL-01',
    itemName: '정밀 볼트',
    orderQuantity: 10,
    warehouseId: 'WH-MAIN',
    courierCode: 'CJ',
    invoiceNo: '1234567890',
    deliveryLevel: 4,
  };

  it('정상 1회 입고 처리 시 재고 증가 및 PO 상태 갱신', async () => {
    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);

    expect(res.isInventoryUpdated).toBe(true);
    expect(res.status).toBe('RECEIVED');
    expect(res.addedQuantity).toBe(10);

    const updates = writes.filter((w) => w.type === 'update');
    expect(updates.length).toBe(1);
    expect(writes.filter((w) => w.ref.includes('Master_Items')).length).toBe(0);
    const poWrites = writes.filter((w) => w.ref.includes('PurchaseOrders'));
    expect(poWrites.length).toBe(1);
  });

  it('같은 발주로 두 번 호출 → 재고 증가 1회만, 두 번째는 alreadyReceived: true 및 추가 쓰기 0', async () => {
    const firstRes = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(firstRes.isInventoryUpdated).toBe(true);
    const writesAfterFirst = writes.length;
    expect(writesAfterFirst).toBeGreaterThan(0);

    // 2nd call with same PO
    const secondRes = await executeAutoGoodsReceipt('COMP-A', sampleInput);
    expect(secondRes.alreadyReceived).toBe(true);
    expect(secondRes.isInventoryUpdated).toBe(false);
    expect(secondRes.addedQuantity).toBe(0);

    // No additional writes
    expect(writes.length).toBe(writesAfterFirst);
  });

  it('품목 없음 → 실패 + 쓰기 0 (신규 유령 품목 생성 방지)', async () => {
    warehouseItemData = null; // 품목 미존재

    const res = await executeAutoGoodsReceipt('COMP-A', sampleInput);

    expect(res.isInventoryUpdated).toBe(false);
    expect(res.status).toBe('FAILED');
    expect(res.summary).toContain('ITEM_NOT_FOUND');
    expect(writes.length).toBe(0);
  });
});
