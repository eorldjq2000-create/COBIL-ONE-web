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
  },
}));

import { executeAutoGoodsReceipt, AutoGoodsReceiptInput } from './autoGoodsReceipt';

describe('autoGoodsReceipt ledger & transaction tests (STK5)', () => {
  let poData: any;
  let poItemData: any;
  let warehouseItemData: any;
  let sets: Array<{ ref: string; data: any }>;
  let updates: Array<{ ref: string; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    poData = { status: 'APPROVED', auto_received: false, received_items: {} };
    poItemData = { price: 2000 };
    warehouseItemData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '베어링' };
    sets = [];
    updates = [];

    const mockAdminDb = {
      doc: vi.fn((path: string) => ({ path, id: path.split('/').pop() })),
      collection: vi.fn((colPath: string) => ({
        doc: vi.fn(() => ({ path: `${colPath}/mock-id-${sets.length + 1}`, id: `mock-id-${sets.length + 1}` })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (docRef: any) => {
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
            sets.push({ ref: ref.path || '', data });
          }),
          update: vi.fn((ref: any, data: any) => {
            updates.push({ ref: ref.path || '', data });
          }),
        };
        return cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
  });

  const baseInput: AutoGoodsReceiptInput = {
    purchaseOrderId: 'PO-100',
    itemId: 'ITEM-1',
    itemName: '베어링',
    orderQuantity: 5,
    warehouseId: 'WH-01',
    courierCode: 'CJ',
    invoiceNo: '123456789',
    deliveryLevel: 4,
  };

  it('1. 이력 1건 필드 및 InboundTransactions 1건 함께 기록', async () => {
    const res = await executeAutoGoodsReceipt('COMP-A', baseInput);
    expect(res.status).toBe('RECEIVED');
    expect(res.isInventoryUpdated).toBe(true);

    const invTx = sets.find((s) => s.ref.includes('Inventory_Transactions'));
    expect(invTx).toBeDefined();
    expect(invTx!.data).toEqual(expect.objectContaining({
      company_code: 'COMP-A',
      item_id: 'ITEM-1',
      item_name: '베어링',
      list_id: 'WH-01',
      type: 'IN',
      sub_type: '택배자동입고',
      quantity: 5,
      previous_quantity: 10,
      new_quantity: 15,
      memo: '택배 자동입고',
      source_po_id: 'PO-100',
      courier_code: 'CJ',
      invoice_no: '123456789',
      created_by: 'SYSTEM_AUTO_RECEIPT',
    }));

    const inboundTx = sets.find((s) => s.ref.includes('InboundTransactions'));
    expect(inboundTx).toBeDefined();
    expect(inboundTx!.data).toEqual(expect.objectContaining({
      item_id: 'ITEM-1',
      item_name: '베어링',
      qty: 5,
      type: 'AUTO_GOODS_RECEIPT',
      source_po_id: 'PO-100',
      courier_code: 'CJ',
      invoice_no: '123456789',
    }));
  });

  it('2. 이미 입고된 PO(wasAlreadyReceived) 경로 → 쓰기 0', async () => {
    poData = { status: 'RECEIVED', auto_received: true, received_items: { 'ITEM-1': true } };

    const res = await executeAutoGoodsReceipt('COMP-A', baseInput);
    expect(res.alreadyReceived).toBe(true);
    expect(res.isInventoryUpdated).toBe(false);
    expect(sets).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it('3. 이동평균 값 동일 계산', async () => {
    // 10개 @ 1000원 + 10개 입고 @ 2000원 -> 이동평균 (10000 + 20000) / 20 = 1500원
    warehouseItemData = { quantity: 10, moving_average_cost: 1000, safety_stock: 5, item_name: '베어링' };
    poItemData = { price: 2000 };

    await executeAutoGoodsReceipt('COMP-A', { ...baseInput, orderQuantity: 10 });

    const itemUpdate = updates.find((u) => u.ref.includes('/Lists/WH-01/Items/ITEM-1'));
    expect(itemUpdate).toBeDefined();
    expect(itemUpdate!.data).toEqual(expect.objectContaining({
      quantity: 20,
      moving_average_cost: 1500,
    }));
  });
});
