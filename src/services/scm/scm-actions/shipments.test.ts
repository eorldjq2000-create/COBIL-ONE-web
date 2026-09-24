import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));

import { handleInboundCheck } from './shipments';

describe('handleInboundCheck', () => {
  let hasWritten = false;
  let transaction: any;
  let adminDb: any;
  let companyRef: any;

  const whRef = { id: 'WH-1' };
  const poRef = { id: 'PO-PENDING', collection: vi.fn() };
  const poItemsSubRef = { id: 'po-items-sub' };
  const inboundRef = { id: 'INB-1' };
  const whItemRef = { id: 'ITEM-1' };
  const txRef = { id: 'TX-INB' };
  const invTxRef = { id: 'INV-TX-1' };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    transaction = {
      get: vi.fn(async () => {
        if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
        return { exists: false, empty: true, docs: [] };
      }),
      set: vi.fn(() => { hasWritten = true; }),
      update: vi.fn(() => { hasWritten = true; }),
      delete: vi.fn(() => { hasWritten = true; }),
    };
    adminDb = { runTransaction: vi.fn(async (cb: any) => cb(transaction)) };
    poRef.collection.mockImplementation((sub: string) => (sub === 'Items' ? poItemsSubRef : {}));
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'InboundOrders') return { doc: vi.fn(() => inboundRef) };
        if (name === 'InboundTransactions') return { doc: vi.fn(() => txRef) };
        if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
        if (name === 'Inventory_Lists') return { doc: vi.fn(() => whRef) };
        if (name === 'Lists') {
          return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whItemRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
        }
        return { doc: vi.fn(() => ({ id: 'other' })) };
      }),
    };
  });

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: 'PO-PENDING', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }], ...payloadOverrides },
    companyRef, adminDb, uid: 'user-checker', company_code: 'COMP-A',
  });

  const setupValidReads = () => {
    const itemDocInPo = { id: 'ITEM-1', ref: { id: 'po-item-doc-ref' }, data: () => ({ item_id: 'ITEM-1', item_name: '테스트부품', quantity: 10, received_qty: 0 }) };
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'V-100' }) };
      if (ref === whItemRef) return { exists: true, data: () => ({ quantity: 15, item_name: '테스트부품' }) };
      if (ref === poItemsSubRef) return { empty: false, docs: [itemDocInPo] };
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('returns 409 if the purchase order is already RECEIVED or COMPLETED (0 writes)', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'RECEIVED' }) };
      return { exists: false };
    });
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(409);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it('returns 400 if warehouse does not exist or is deleted (0 writes)', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      return { exists: false };
    });
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(400);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it('returns 404 if purchase order does not exist (0 writes)', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      return { exists: false };
    });
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(404);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it('returns 409 if purchase order status is PENDING_APPROVAL or CANCELLED (0 writes)', async () => {
    for (const status of ['PENDING_APPROVAL', 'CANCELLED']) {
      hasWritten = false;
      transaction.get.mockImplementation(async (ref: any) => {
        if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
        if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
        if (ref === poRef) return { exists: true, data: () => ({ status }) };
        return { exists: false };
      });
      const res = await handleInboundCheck(getCtx() as any);
      expect(res.status).toBe(409);
      expect(transaction.set).not.toHaveBeenCalled();
    }
  });

  it('returns 400 if good_qty is "abc", -1, or 1.5 (0 writes)', async () => {
    for (const qty of ['abc', -1, 1.5]) {
      const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: qty, defect_qty: 0 }] }) as any);
      expect(res.status).toBe(400);
      expect(transaction.set).not.toHaveBeenCalled();
    }
  });

  it('returns 400 if item is not in purchase order (0 writes)', async () => {
    setupValidReads();
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'NON-EXISTENT-ITEM', good_qty: 5, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(400);
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it('returns 400 if received quantity exceeds purchase order quantity (0 writes)', async () => {
    setupValidReads();
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 15, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(400);
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it('returns 400 if duplicate item_ids appear in request items (0 writes)', async () => {
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 2, defect_qty: 0 }, { item_id: 'ITEM-1', good_qty: 3, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(400);
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it('increments warehouse stock, writes Inventory_Transactions, and marks PO as RECEIVED when all items received without read-after-write', async () => {
    setupValidReads();
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);

    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 25 }));
    expect(transaction.set).toHaveBeenCalledWith(invTxRef, expect.objectContaining({ type: 'IN', quantity: 10, previous_quantity: 15, new_quantity: 25 }));
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({ status: 'RECEIVED' }));
  });

  it('second partial inbound round (0/0 items excluded by client) completes PO and returns 200', async () => {
    const item1Doc = { id: 'ITEM-1', ref: { id: 'ref-1' }, data: () => ({ item_id: 'ITEM-1', item_name: '품목1', quantity: 10, received_qty: 10 }) };
    const item2Doc = { id: 'ITEM-2', ref: { id: 'ref-2' }, data: () => ({ item_id: 'ITEM-2', item_name: '품목2', quantity: 5, received_qty: 0 }) };
    const whItem2Ref = { id: 'ITEM-2' };

    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'V-100' }) };
      if (ref === poItemsSubRef) return { empty: false, docs: [item1Doc, item2Doc] };
      if (ref === whItem2Ref || ref?.id === 'ITEM-2') return { exists: true, data: () => ({ quantity: 20, item_name: '품목2' }) };
      return { exists: false, empty: true, docs: [] };
    });

    // Client sends only ITEM-2 because ITEM-1 was already fulfilled and excluded as 0/0
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-2', good_qty: 5, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(item2Doc.ref, expect.objectContaining({ received_qty: 5 }));
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({ status: 'RECEIVED' }));
  });

  it('returns 500 when error.status is a non-integer string like "abc"', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) {
        throw Object.assign(new Error('Internal database timeout'), { status: 'abc' });
      }
      return { exists: false };
    });
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('서버 내부 오류가 발생했습니다.');
  });
});
