import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));

import { applyInboundStockInTx } from './shipmentsInboundStock';

describe('shipmentsInboundStock branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];
  let updates: { ref: any; data: any }[] = [];

  const transaction = {
    set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
    update: vi.fn((ref, data) => { updates.push({ ref, data }); }),
  };

  const invTxRef = { id: 'INV-TX-1', col: 'Inventory_Transactions' };
  const companyRef = {
    collection: vi.fn((name: string) => {
      if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
      return { doc: vi.fn(() => ({ id: 'other' })) };
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    updates = [];
  });

  it('기존 재고 존재 시: branchUid 전달되면 Inventory_Transactions에 branch_uid 기록', () => {
    applyInboundStockInTx({
      transaction: transaction as any,
      companyRef,
      whStock: {
        ref: { id: 'WH-ITEM-1' },
        exists: true,
        prevQty: 10,
        snapDoc: { data: () => ({ safety_stock: 5, moving_average_cost: 1000 }) },
      },
      itemId: 'ITEM-1',
      itemName: '부품A',
      goodQty: 5,
      poUnitPrice: 1200,
      whId: 'WH-1',
      company_code: 'COMP-A',
      uid: 'user-1',
      poId: 'PO-100',
      branchUid: 'B1',
    });

    const txWrite = writes.find(w => w.ref === invTxRef);
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('B1');
    expect(txWrite!.data.type).toBe('IN');
    expect(txWrite!.data.quantity).toBe(5);
  });

  it('신규 재고 생성 시: branchUid 전달되면 Inventory_Transactions에 branch_uid 기록', () => {
    applyInboundStockInTx({
      transaction: transaction as any,
      companyRef,
      whStock: {
        ref: { id: 'WH-ITEM-2' },
        exists: false,
        prevQty: 0,
      },
      itemId: 'ITEM-2',
      itemName: '부품B',
      goodQty: 8,
      poUnitPrice: 2000,
      whId: 'WH-1',
      company_code: 'COMP-A',
      uid: 'user-2',
      poId: 'PO-200',
      branchUid: 'B2',
    });

    const txWrite = writes.find(w => w.ref === invTxRef);
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('B2');
    expect(txWrite!.data.type).toBe('IN');
  });

  it('goodQty <= 0 시 쓰기 0', () => {
    applyInboundStockInTx({
      transaction: transaction as any,
      companyRef,
      whStock: { ref: { id: 'WH-ITEM-3' }, exists: true, prevQty: 10 },
      itemId: 'ITEM-3',
      itemName: '부품C',
      goodQty: 0,
      poUnitPrice: 1000,
      whId: 'WH-1',
      company_code: 'COMP-A',
      uid: 'user-3',
      poId: 'PO-300',
      branchUid: 'B1',
    });

    expect(writes).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });
});
