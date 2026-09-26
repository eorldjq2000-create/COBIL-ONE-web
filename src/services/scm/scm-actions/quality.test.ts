import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));

import { handleProcessReturn, handleCreatePostReceiptReturn } from './quality';

function assertNoUndefined(data: any, path = ''): void {
  if (data === undefined) throw new Error(`Firestore cannot write undefined value at ${path || 'root'}`);
  if (data !== null && typeof data === 'object') for (const [k, v] of Object.entries(data)) assertNoUndefined(v, path ? `${path}.${k}` : k);
}

describe('품질 반품 처리 (quality scm-actions)', () => {
  let hasWritten = false, transaction: any, adminDb: any, companyRef: any;
  let returnUpdatePayload: any = null, journalSetPayload: any = null, invTxSetPayload: any = null, returnSetPayload: any = null;

  const returnRef = { id: 'RET-001' }, inboundRef = { id: 'INB-001' }, poRef = { id: 'PO-001', collection: vi.fn() };
  const poItemsSubRef = { id: 'po-items-sub' }, whRef = { id: 'WH-001' }, whItemRef = { id: 'ITEM-1' };
  const journalRef = { id: 'JRN-001' }, invTxRef = { id: 'INV-TX-001' };

  beforeEach(() => {
    vi.clearAllMocks(); hasWritten = false;
    returnUpdatePayload = null; journalSetPayload = null; invTxSetPayload = null; returnSetPayload = null;
    transaction = {
      get: vi.fn(async () => {
        if (hasWritten) throw new Error('Firestore transactions require all reads before writes.');
        return { exists: false, empty: true, docs: [] };
      }),
      set: vi.fn((ref: any, data: any) => {
        hasWritten = true; assertNoUndefined(data);
        if (ref === journalRef || ref?.id?.startsWith('JRN')) journalSetPayload = data;
        if (ref === invTxRef) invTxSetPayload = data;
        if (ref?.id?.startsWith('RET')) returnSetPayload = data;
      }),
      update: vi.fn((ref: any, data: any) => { hasWritten = true; assertNoUndefined(data); if (ref === returnRef) returnUpdatePayload = data; }),
      delete: vi.fn(() => { hasWritten = true; }),
    };
    adminDb = {
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) })) })) })),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
    poRef.collection.mockImplementation((sub: string) => (sub === 'Items' ? poItemsSubRef : {}));
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'Returns') return { doc: vi.fn((id?: string) => (id ? returnRef : { id: `RET-${Date.now()}` })) };
        if (name === 'InboundOrders') return { doc: vi.fn(() => inboundRef) };
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'Inventory_Lists') return { doc: vi.fn(() => whRef) };
        if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
        if (name === 'JournalEntries') return { doc: vi.fn(() => journalRef), where: vi.fn((f1: string, _op1: string, v1: any) => ({ where: vi.fn((f2: string, _op2: string, v2: any) => ({ _q: 'JE_QUERY', f1, v1, f2, v2, limit: vi.fn(() => ({ _q: 'PJ', f1, v1, f2, v2 })) })) })) };
        if (name === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whItemRef), where: vi.fn(() => ({ limit: vi.fn(() => ({ _q: 'SKU' })) })) })) })) };
        return { doc: vi.fn(() => ({ id: 'other' })) };
      }),
    };
  });

  const getCtx = (payload: any = {}) => ({ payload, companyRef, adminDb, uid: 'tester-uid', company_code: 'COMP-TEST' });
  const mockTxGet = (fn: (ref: any) => any) => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads before writes.');
      return fn(ref) || { exists: false, empty: true, docs: [] };
    });
  };

  describe('1. 검수 불량 반품 (handleProcessReturn)', () => {
    it('검수 불량 반품 처리 시 Items 및 창고 재고에 대한 쓰기가 0건이어야 함', async () => {
      mockTxGet(ref => ref === returnRef ? { exists: true, data: () => ({ status: 'PENDING_CONFIRM', item_id: 'ITEM-1', qty: 5, source_inbound: 'INB-001' }) } : ref === inboundRef ? { exists: true, data: () => ({ order_id: 'PO-001' }) } : ref === poRef ? { exists: true, data: () => ({ supplier_id: 'SUPP-99', items: [{ item_id: 'ITEM-1', unit_price: 2500 }] }) } : null);
      const res = await handleProcessReturn(getCtx({ returnId: 'RET-001' }) as any);
      expect(res.status).toBe(200);
      expect(returnUpdatePayload.replacement_pending_qty).toBe(5);
      expect(transaction.update).toHaveBeenCalledTimes(1);
    });

    it('매입 전표가 없는 경우에도 전표 0 및 DEFECT_NOT_BOOKED 사유 기록', async () => {
      mockTxGet(ref => ref === returnRef ? { exists: true, data: () => ({ status: 'PENDING', item_id: 'ITEM-1', qty: 2, order_id: 'PO-001' }) } : ref === poRef ? { exists: true, data: () => ({ supplier_id: 'SUPP-1', items: [{ item_id: 'ITEM-1', unit_price: 3000 }] }) } : null);
      const res = await handleProcessReturn(getCtx({ returnId: 'RET-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnUpdatePayload.journal_skipped_reason).toBe('DEFECT_NOT_BOOKED');
    });

    it('매입 전표가 있는 경우에도 검수 불량 반품은 역분개 생략 및 DEFECT_NOT_BOOKED 기록', async () => {
      mockTxGet(ref => ref === returnRef ? { exists: true, data: () => ({ status: 'PENDING', item_id: 'ITEM-1', qty: 4, order_id: 'PO-001' }) } : ref === poRef ? { exists: true, data: () => ({ supplier_id: 'SUPP-1', items: [{ item_id: 'ITEM-1', unit_price: 5000 }] }) } : ref?._q === 'PJ' ? { empty: false, docs: [{ id: 'PJ-1' }] } : null);
      const res = await handleProcessReturn(getCtx({ returnId: 'RET-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnUpdatePayload.journal_skipped_reason).toBe('DEFECT_NOT_BOOKED');
      expect(returnUpdatePayload.amount).toBe(20000);
    });

    it('발주 단가를 못 찾을 경우 전표 생성 생략 및 DEFECT_NOT_BOOKED 기록', async () => {
      mockTxGet(ref => ref === returnRef ? { exists: true, data: () => ({ status: 'PENDING', item_id: 'ITEM-UNKNOWN', qty: 3, order_id: 'PO-001' }) } : ref === poRef ? { exists: true, data: () => ({ supplier_id: 'SUPP-1', items: [] }) } : null);
      const res = await handleProcessReturn(getCtx({ returnId: 'RET-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnUpdatePayload.unit_price).toBeNull();
      expect(returnUpdatePayload.journal_skipped_reason).toBe('DEFECT_NOT_BOOKED');
    });

    it('이미 COMPLETED 된 문서는 409 반환 및 쓰기 0건', async () => {
      mockTxGet(ref => ref === returnRef ? { exists: true, data: () => ({ status: 'COMPLETED', item_id: 'ITEM-1', qty: 1 }) } : null);
      const res = await handleProcessReturn(getCtx({ returnId: 'RET-001' }) as any);
      expect(res.status).toBe(409);
      expect(transaction.set).not.toHaveBeenCalled();
      expect(transaction.update).not.toHaveBeenCalled();
    });
  });

  describe('2. 입고 후 반품 (handleCreatePostReceiptReturn)', () => {
    const baseStockGet = (ref: any, qty = 20, price = 1000) => {
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      if (ref === whItemRef) return { exists: true, data: () => ({ quantity: qty, item_name: '부품' }) };
      if (ref === poRef) return { exists: true, data: () => ({ supplier_id: 'SUPP-1', items: [{ item_id: 'ITEM-1', unit_price: price }] }) };
      return null;
    };

    it('재고 충분 시 재고 차감, OUT 트랜잭션 기록, Returns 문서 1건 생성', async () => {
      mockTxGet(ref => baseStockGet(ref, 20, 1500) || ((ref?._q === 'PJ' || (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE')) ? { empty: false, docs: [{ id: 'PJ-EXIST', data: () => ({ total_amount: 10000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', item_id: 'ITEM-1', qty: 5, warehouse_id: 'WH-001', reason: '불량 발견 반품' }) as any);
      expect(res.status).toBe(200);
      expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 15 }));
      expect(invTxSetPayload).toMatchObject({ type: 'OUT', quantity: 5, previous_quantity: 20, new_quantity: 15 });
      expect(returnSetPayload).toMatchObject({ return_type: 'POST_RECEIPT', status: 'COMPLETED', qty: 5, unit_price: 1500, amount: 7500 });
      expect(journalSetPayload).toMatchObject({ total_amount: 7500, status: 'DRAFT', source: 'PURCHASE_RETURN' });
    });

    it('payload unit_price를 보내도 발주 단가 없으면 unit_price null 및 전표 생략', async () => {
      mockTxGet(ref => (ref === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : ref === whItemRef ? { exists: true, data: () => ({ quantity: 10, item_name: '부품' }) } : ref === poRef ? { exists: true, data: () => ({ supplier_id: 'SUPP-X', items: [] }) } : (ref?._q === 'PJ' || (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE')) ? { empty: false, docs: [{ id: 'PJ-1', data: () => ({ total_amount: 8000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', item_id: 'ITEM-1', qty: 2, warehouse_id: 'WH-001', unit_price: 99999, supplier_id: 'FAKE_SUPPLIER' }) as any);
      expect(res.status).toBe(200);
      expect(returnSetPayload.unit_price).toBeNull();
      expect(returnSetPayload.journal_skipped_reason).toBe('NO_UNIT_PRICE');
      expect(journalSetPayload).toBeNull();
    });

    it('입고 후 반품이 inbound_id 로 전표 조회(다른 입고에만 전표 있으면 NO_PURCHASE_JOURNAL)', async () => {
      mockTxGet(ref => baseStockGet(ref, 20, 1500) || (ref?._q === 'PJ' ? (ref.f2 === 'inbound_id' && ref.v2 === 'INB-TARGET' ? { empty: false, docs: [{ id: 'PJ-1' }] } : { empty: true, docs: [] }) : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', inbound_id: 'INB-OTHER', item_id: 'ITEM-1', qty: 2, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnSetPayload.journal_skipped_reason).toBe('NO_PURCHASE_JOURNAL');
    });

    it('재고 부족 시 409 반환 및 쓰기 0건', async () => {
      mockTxGet(ref => (ref === whRef ? { exists: true, data: () => ({ is_deleted: false }) } : ref === whItemRef ? { exists: true, data: () => ({ quantity: 3, item_name: '완성부품' }) } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', item_id: 'ITEM-1', qty: 10, warehouse_id: 'WH-001', reason: '부족 테스트' }) as any);
      expect(res.status).toBe(409);
      expect(transaction.set).not.toHaveBeenCalled();
      expect(transaction.update).not.toHaveBeenCalled();
    });

    it('매입 전표 8,000·기존 반품 전표 6,000 에 이번 3,000 → 전표 0·EXCEEDS_BOOKED_PURCHASE·재고는 차감', async () => {
      mockTxGet(ref => baseStockGet(ref) || (ref?._q === 'PJ' ? { empty: false, docs: [{ id: 'PJ-1', data: () => ({ total_amount: 8000 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN') ? { empty: false, docs: [{ id: 'PR-1', data: () => ({ total_amount: 6000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', inbound_id: 'INB-001', item_id: 'ITEM-1', qty: 3, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnSetPayload.journal_skipped_reason).toBe('EXCEEDS_BOOKED_PURCHASE');
      expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 17 }));
      expect(invTxSetPayload).toMatchObject({ type: 'OUT', quantity: 3, previous_quantity: 20, new_quantity: 17 });
    });

    it('매입 전표 8,000·기존 반품 전표 6,000 에 이번 2,000 → 전표 생성 및 inbound_id 기록', async () => {
      mockTxGet(ref => baseStockGet(ref) || (ref?._q === 'PJ' ? { empty: false, docs: [{ id: 'PJ-1', data: () => ({ total_amount: 8000 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN') ? { empty: false, docs: [{ id: 'PR-1', data: () => ({ total_amount: 6000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', inbound_id: 'INB-001', item_id: 'ITEM-1', qty: 2, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toMatchObject({ total_amount: 2000, source: 'PURCHASE_RETURN', inbound_id: 'INB-001' });
      expect(returnSetPayload.journal_skipped_reason).toBeUndefined();
      expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 18 }));
    });

    it('발주 기준: 매입 10,000·기존 반품 전표 8,000(order_id) 에 이번 3,000 → 전표 0·EXCEEDS_BOOKED_PURCHASE', async () => {
      mockTxGet(ref => baseStockGet(ref) || ((ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE' && ref.f2 === 'source_doc_id') ? { empty: false, docs: [{ id: 'PJ-1', data: () => ({ total_amount: 10000 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN' && ref.f2 === 'order_id') ? { empty: false, docs: [{ id: 'PR-1', data: () => ({ total_amount: 8000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', item_id: 'ITEM-1', qty: 3, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnSetPayload.journal_skipped_reason).toBe('EXCEEDS_BOOKED_PURCHASE');
      expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 17 }));
    });

    it('발주 기준: 매입 10,000·기존 반품 전표 8,000(order_id) 에 이번 2,000 → 전표 생성·order_id 기록', async () => {
      mockTxGet(ref => baseStockGet(ref) || ((ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE' && ref.f2 === 'source_doc_id') ? { empty: false, docs: [{ id: 'PJ-1', data: () => ({ total_amount: 10000 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN' && ref.f2 === 'order_id') ? { empty: false, docs: [{ id: 'PR-1', data: () => ({ total_amount: 8000 }) }] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', item_id: 'ITEM-1', qty: 2, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toMatchObject({ total_amount: 2000, source: 'PURCHASE_RETURN', order_id: 'PO-001' });
      expect(returnSetPayload.journal_skipped_reason).toBeUndefined();
      expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 18 }));
    });

    it('발주 기준으로 150 반품한 뒤 입고 id 를 넣어 100 반품(발주 매입 합 200) → EXCEEDS', async () => {
      mockTxGet(ref => baseStockGet(ref, 200, 1) || (ref?._q === 'PJ' && ref.f2 === 'inbound_id' ? { empty: false, docs: [{ id: 'PJ-INB', data: () => ({ total_amount: 150 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE' && ref.f2 === 'source_doc_id') ? { empty: false, docs: [{ id: 'PJ-PO', data: () => ({ total_amount: 200 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN' && ref.f2 === 'order_id') ? { empty: false, docs: [{ id: 'PR-PO', data: () => ({ total_amount: 150 }) }] } : (ref?._q === 'JE_QUERY' && ref.v1 === 'PURCHASE_RETURN' && ref.f2 === 'inbound_id') ? { empty: true, docs: [] } : null));
      const res = await handleCreatePostReceiptReturn(getCtx({ order_id: 'PO-001', inbound_id: 'INB-001', item_id: 'ITEM-1', qty: 100, warehouse_id: 'WH-001' }) as any);
      expect(res.status).toBe(200);
      expect(journalSetPayload).toBeNull();
      expect(returnSetPayload.journal_skipped_reason).toBe('EXCEEDS_BOOKED_PURCHASE');
    });
  });
});
