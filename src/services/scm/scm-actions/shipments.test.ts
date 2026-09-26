import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));

import { handleInboundCheck } from './shipments';

describe('handleInboundCheck', () => {
  let hasWritten = false;
  let transaction: any, adminDb: any, companyRef: any;
  const whRef = { id: 'WH-1' }, poRef = { id: 'PO-PENDING', collection: vi.fn() }, poItemsSubRef = { id: 'po-items-sub' };
  const inboundRef = { id: 'INB-1' }, whItemRef = { id: 'ITEM-1' }, txRef = { id: 'TX-INB' }, invTxRef = { id: 'INV-TX-1' }, journalRef = { id: 'JE-1' };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    transaction = {
      get: vi.fn(async () => {
        if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
        return { exists: false, empty: true, docs: [] };
      }),
      set: vi.fn(() => { hasWritten = true; }), update: vi.fn(() => { hasWritten = true; }), delete: vi.fn(() => { hasWritten = true; }),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) })) })) })) })),
    };
    poRef.collection.mockImplementation((sub: string) => (sub === 'Items' ? poItemsSubRef : {}));
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'InboundOrders') return { doc: vi.fn(() => inboundRef) };
        if (name === 'JournalEntries') return { doc: vi.fn(() => journalRef) };
        if (name === 'InboundTransactions') return { doc: vi.fn(() => txRef) };
        if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
        if (name === 'Inventory_Lists') return { doc: vi.fn(() => whRef) };
        if (name === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn((id: string) => (id === 'ITEM-1' ? whItemRef : { id })), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
        return { doc: vi.fn(() => ({ id: 'other' })) };
      }),
    };
  });

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: 'PO-PENDING', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }], ...payloadOverrides },
    companyRef, adminDb, uid: 'user-checker', company_code: 'COMP-A',
  });

  const expectZeroWrites = (res: any, status: number) => {
    expect(res.status).toBe(status);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  };

  const mockPostingMode = (mode: string) => {
    adminDb.collection = vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: mode }) }) })) })) })) }));
  };

  const mockInboundReads = (items: Array<{ id: string; name?: string; price?: number; cost?: number; stock?: number }>, poStatus = 'APPROVED', supplierId = 'SUPP-1') => {
    const docs = items.map((it) => ({
      id: it.id, ref: { id: `r_${it.id}` },
      data: () => ({ item_id: it.id, item_name: it.name || it.id, quantity: 10, received_qty: 0, ...(it.price ? { unit_price: it.price } : it.cost ? { price: it.cost } : {}) }),
    }));
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: poStatus, supplier_id: supplierId }) };
      if (ref === poItemsSubRef) return { empty: false, docs };
      const matched = items.find((it) => it.id === ref?.id);
      if (matched || ref === whItemRef) return { exists: true, data: () => ({ quantity: matched?.stock ?? 15, item_name: matched?.name || '테스트부품' }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('returns 409 if the purchase order is already RECEIVED or COMPLETED (0 writes)', async () => {
    transaction.get.mockImplementation(async (ref: any) => (ref === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : ref === poRef ? { exists: true, data: () => ({ status: 'RECEIVED' }) } : { exists: false }));
    expectZeroWrites(await handleInboundCheck(getCtx() as any), 409);
  });

  it('returns 400 if warehouse does not exist or is deleted (0 writes)', async () => {
    transaction.get.mockImplementation(async () => ({ exists: false }));
    expectZeroWrites(await handleInboundCheck(getCtx() as any), 400);
  });

  it('returns 404 if purchase order does not exist (0 writes)', async () => {
    transaction.get.mockImplementation(async (ref: any) => (ref === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : { exists: false }));
    expectZeroWrites(await handleInboundCheck(getCtx() as any), 404);
  });

  it('returns 409 if purchase order status is PENDING_APPROVAL or CANCELLED (0 writes)', async () => {
    for (const status of ['PENDING_APPROVAL', 'CANCELLED']) {
      hasWritten = false;
      transaction.get.mockImplementation(async (ref: any) => (ref === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : ref === poRef ? { exists: true, data: () => ({ status }) } : { exists: false }));
      expectZeroWrites(await handleInboundCheck(getCtx() as any), 409);
    }
  });

  it('returns 400 if good_qty is "abc", -1, or 1.5 (0 writes)', async () => {
    for (const qty of ['abc', -1, 1.5]) {
      expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: qty, defect_qty: 0 }] }) as any), 400);
    }
  });

  it('returns 400 if item is not in purchase order (0 writes)', async () => {
    mockInboundReads([{ id: 'ITEM-1' }]);
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'NON-EXISTENT-ITEM', good_qty: 5, defect_qty: 0 }] }) as any), 400);
  });

  it('returns 400 if received quantity exceeds purchase order quantity (0 writes)', async () => {
    mockInboundReads([{ id: 'ITEM-1' }]);
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 15, defect_qty: 0 }] }) as any), 400);
  });

  it('returns 400 if duplicate item_ids appear in request items (0 writes)', async () => {
    expectZeroWrites(await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 2, defect_qty: 0 }, { item_id: 'ITEM-1', good_qty: 3, defect_qty: 0 }] }) as any), 400);
  });

  it('increments warehouse stock, writes Inventory_Transactions, and marks PO as RECEIVED when all items received without read-after-write', async () => {
    mockInboundReads([{ id: 'ITEM-1', stock: 15 }]);
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 25 }));
    expect(transaction.set).toHaveBeenCalledWith(invTxRef, expect.objectContaining({ type: 'IN', quantity: 10, previous_quantity: 15, new_quantity: 25 }));
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({ status: 'RECEIVED' }));
  });

  it('second partial inbound round (0/0 items excluded by client) completes PO and returns 200', async () => {
    const item1Doc = { id: 'ITEM-1', ref: { id: 'ref-1' }, data: () => ({ item_id: 'ITEM-1', item_name: '품목1', quantity: 10, received_qty: 10 }) };
    const item2Doc = { id: 'ITEM-2', ref: { id: 'ref-2' }, data: () => ({ item_id: 'ITEM-2', item_name: '품목2', quantity: 5, received_qty: 0 }) };
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'V-100' }) };
      if (ref === poItemsSubRef) return { empty: false, docs: [item1Doc, item2Doc] };
      if (ref?.id === 'ITEM-2') return { exists: true, data: () => ({ quantity: 20, item_name: '품목2' }) };
      return { exists: false, empty: true, docs: [] };
    });
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-2', good_qty: 5, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(item2Doc.ref, expect.objectContaining({ received_qty: 5 }));
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({ status: 'RECEIVED' }));
  });

  it('returns 500 when error.status is a non-integer string like "abc"', async () => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === whRef) throw Object.assign(new Error('Internal timeout'), { status: 'abc' });
      return { exists: false };
    });
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('서버 내부 오류가 발생했습니다.');
  });

  it('creates purchase journal for 2 items with prices following IMMEDIATE posting mode (status POSTED)', async () => {
    mockPostingMode('IMMEDIATE');
    mockInboundReads([{ id: 'ITEM-1', name: '부품1', price: 1000, stock: 10 }, { id: 'ITEM-2', name: '부품2', cost: 3000, stock: 5 }]);
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 2, defect_qty: 0 }, { item_id: 'ITEM-2', good_qty: 3, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).toHaveBeenCalledWith(journalRef, expect.objectContaining({
      type: 'MANUAL', source: 'PURCHASE', source_doc_id: 'PO-PENDING', status: 'POSTED', supplier_id: 'SUPP-1', total_amount: 11000,
      lines: [expect.objectContaining({ account_code: '146', debit: 11000, credit: 0 }), expect.objectContaining({ account_code: '251', debit: 0, credit: 11000 })],
    }));
    expect(transaction.set).toHaveBeenCalledWith(inboundRef, expect.objectContaining({ journal_id: 'JE-1' }));
  });

  it('creates purchase journal with status DRAFT when posting mode is IMPORTANT_ONLY', async () => {
    mockPostingMode('IMPORTANT_ONLY');
    mockInboundReads([{ id: 'ITEM-1', price: 2000 }]);
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 4, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).toHaveBeenCalledWith(journalRef, expect.objectContaining({ source: 'PURCHASE', status: 'DRAFT', total_amount: 8000 }));
  });

  it('skips purchase journal when one item lacks unit price, sets NO_UNIT_PRICE on Inbounds, and still increments stock', async () => {
    mockInboundReads([{ id: 'ITEM-1', price: 1000, stock: 10 }, { id: 'ITEM-2', stock: 5 }]);
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 2, defect_qty: 0 }, { item_id: 'ITEM-2', good_qty: 3, defect_qty: 0 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).not.toHaveBeenCalledWith(journalRef, expect.anything());
    expect(transaction.set).toHaveBeenCalledWith(inboundRef, expect.objectContaining({ journal_skipped_reason: 'NO_UNIT_PRICE', journal_missing_price_items: ['ITEM-2'] }));
    expect(transaction.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'ITEM-1' }), expect.objectContaining({ quantity: 12 }));
    expect(transaction.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'ITEM-2' }), expect.objectContaining({ quantity: 8 }));
  });

  it('skips purchase journal when all items have good_qty 0 (all defective)', async () => {
    mockInboundReads([{ id: 'ITEM-1', price: 1000 }]);
    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-1', good_qty: 0, defect_qty: 5 }] }) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).not.toHaveBeenCalledWith(journalRef, expect.anything());
    expect(transaction.set).toHaveBeenCalledWith(inboundRef, expect.objectContaining({ journal_skipped_reason: 'NO_GOOD_QTY' }));
  });
});
