import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'),
    increment: vi.fn((n: number) => n),
  },
}));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn().mockResolvedValue('MANUAL'),
  resolveEntryStatus: vi.fn().mockReturnValue('DRAFT'),
}));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true),
  AccountingMonthLockedError: class extends Error {},
}));
vi.mock('@/lib/qms/inboundQuality', () => ({
  planQmsInbound: vi.fn().mockResolvedValue({ qmsSubscribed: false }),
  verifyQmsInboundInTx: vi.fn().mockResolvedValue(undefined),
  writeQmsInboundInTx: vi.fn().mockReturnValue({ qms_pending: 0 }),
}));

import { handleInboundCheck } from './shipments';

describe('IV3 INBOUND_CHECK moving_average_cost & status', () => {
  let hasWritten = false;
  let transaction: any, adminDb: any, companyRef: any;
  const whRef = { id: 'WH-1' }, poRef = { id: 'PO-1', collection: vi.fn() }, poItemsSubRef = { id: 'po-items-sub' };
  const inboundRef = { id: 'INB-1' }, whItemRef = { id: 'ITEM-1' }, txRef = { id: 'TX-INB' }, invTxRef = { id: 'INV-TX-1' };
  let poStatus = 'APPROVED', poItemsDocs: any[] = [], whItemDocData: any = null;

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    poStatus = 'APPROVED';
    poItemsDocs = [];
    whItemDocData = null;

    transaction = {
      get: vi.fn(async (ref: any) => {
        if (hasWritten) {
          throw new Error('Firestore transactions require all reads to be executed before all writes.');
        }
        if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
        if (ref === poRef) return { exists: true, data: () => ({ status: poStatus, supplier_id: 'SUPP-1' }) };
        if (ref === poItemsSubRef) return { empty: poItemsDocs.length === 0, docs: poItemsDocs };
        if (ref === whItemRef || ref?.id === 'ITEM-1' || ref?.id === 'NEW-ITEM') {
          return whItemDocData ? { exists: true, data: () => whItemDocData, ref } : { exists: false, ref };
        }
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
          return {
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn((id: string) => (id === 'NEW-ITEM' ? { id: 'NEW-ITEM' } : whItemRef)),
                where: vi.fn(() => ({ limit: vi.fn(() => ({})) })),
              })),
            })),
          };
        }
        return { doc: vi.fn(() => ({ id: 'other' })) };
      }),
    };
  });

  const getCtx = (items: any[]) => ({
    payload: { order_id: 'PO-1', warehouse_id: 'WH-1', items },
    companyRef, adminDb, uid: 'user-checker', company_code: 'COMP-1',
  });

  it('재고 10·평균 1000 + 입고 10·단가 2000 → 평균 1500·수량 20', async () => {
    whItemDocData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 10, received_qty: 0, price: 2000 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 20, moving_average_cost: 1500, status: '정상' }));
    expect(transaction.set).toHaveBeenCalledWith(invTxRef, expect.objectContaining({ type: 'IN', quantity: 10, previous_quantity: 10, new_quantity: 20 }));
  });

  it('PO 단가 없음 → moving_average_cost 키 없음', async () => {
    whItemDocData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 10, received_qty: 0 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(200);
    const updateCall = transaction.update.mock.calls.find((c: any) => c[0] === whItemRef);
    expect(updateCall[1].quantity).toBe(20);
    expect(updateCall[1].status).toBe('정상');
    expect(updateCall[1]).not.toHaveProperty('moving_average_cost');
  });

  it('첫 입고(평균 없음) → 입고단가', async () => {
    whItemDocData = { quantity: 0, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 10, received_qty: 0, price: 3000 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 10, moving_average_cost: 3000, status: '정상' }));
  });

  it('재고 −5 에서 입고', async () => {
    whItemDocData = { quantity: -5, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 10, received_qty: 0, price: 2000 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 5, moving_average_cost: 2000, status: '부족' }));
  });

  it('부분 입고 2회 누적 평균', async () => {
    // 1회차: 0개에서 10개 입고 (단가 1000)
    whItemDocData = { quantity: 0, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 20, received_qty: 0, unit_price: 1000 }) }];
    await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 10, moving_average_cost: 1000 }));

    // 2회차: 재고 10·평균 1000에서 10개 추가 입고 (단가 2000)
    hasWritten = false;
    whItemDocData = { quantity: 10, moving_average_cost: 1000, safety_stock: 10, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 20, received_qty: 10, price: 2000 }) }];
    await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(transaction.update).toHaveBeenCalledWith(whItemRef, expect.objectContaining({ quantity: 20, moving_average_cost: 1500 }));
  });

  it('전량 불량 → 재고·평균 무변경', async () => {
    whItemDocData = { quantity: 10, moving_average_cost: 1000, item_name: '부품A' };
    poItemsDocs = [{ id: 'ITEM-1', ref: { id: 'r1' }, data: () => ({ item_id: 'ITEM-1', item_name: '부품A', quantity: 10, received_qty: 0, price: 2000 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 0, defect_qty: 10 }]) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).not.toHaveBeenCalledWith(whItemRef, expect.anything());
  });

  it('새 품목 생성 시 평균 = 단가', async () => {
    whItemDocData = null; // 품목 미존재
    poItemsDocs = [{ id: 'NEW-ITEM', ref: { id: 'r2' }, data: () => ({ item_id: 'NEW-ITEM', item_name: '신규품목', quantity: 10, received_qty: 0, price: 2500 }) }];
    const res = await handleInboundCheck(getCtx([{ item_id: 'NEW-ITEM', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).toHaveBeenCalledWith(expect.objectContaining({ id: 'NEW-ITEM' }), expect.objectContaining({
      sku_code: 'NEW-ITEM', quantity: 10, moving_average_cost: 2500, status: '정상',
    }));
  });

  it('권한·상태 거부 → 쓰기 0', async () => {
    poStatus = 'CANCELLED';
    const res = await handleInboundCheck(getCtx([{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }]) as any);
    expect(res.status).toBe(409);
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });
});
