import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), assertMonthOpen = vi.fn();
  const generateDocNumber = vi.fn(async () => 'SR-20261003-0001');
  const logWORMEvent = vi.fn(async () => ({ logId: 'worm-1', wormHash: 'hash-1' }));
  return { transaction, runTransaction, doc, collection, assertMonthOpen, generateDocNumber, logWORMEvent, db: { collection, runTransaction } };
});

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: mocks.assertMonthOpen,
  AccountingMonthLockedError: class extends Error { readonly status = 409; },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));

import { processSalesReturn, computeRequestHash } from './salesReturn';

describe('services/sales/salesReturn - Business Logic', () => {
  const itemsSubRef = { id: 'SO-1-Items' };
  const soRef = { id: 'SO-1', collection: vi.fn((sub: string) => (sub === 'Items' ? itemsSubRef : {})) };
  const shipRef = { id: 'SH-1' }, returnRef = { id: 'SR_KEY1' };
  const ledgerRef = { id: 'SALE_SH-1' }, whItemRef = { id: 'WH-ITEM-1' };
  let writtenSets: any[] = [], writtenUpdates: any[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = []; writtenUpdates = [];
    mocks.transaction.set.mockImplementation((ref: any, data: any) => writtenSets.push({ ref, data }));
    mocks.transaction.update.mockImplementation((ref: any, data: any) => writtenUpdates.push({ ref, data }));

    const createDocMock = (id?: string): any => {
      if (id === 'SH-1') return shipRef;
      if (id === 'SO-1') return soRef;
      if (id === 'SALE_SH-1') return ledgerRef;
      if (id === 'SR_KEY1') return returnRef;
      if (id === 'WH-ITEM-1') return whItemRef;
      const d: any = { id: id || 'doc-id' };
      d.collection = vi.fn((sub: string) => createColMock(sub));
      d.delete = vi.fn(async () => {});
      return d;
    };
    const createColMock = (_sub: string): any => ({
      doc: vi.fn((id?: string) => createDocMock(id)),
      where: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => ({ _isJournalQuery: true })),
        })),
      })),
    });

    mocks.collection.mockImplementation((name: string) => createColMock(name));
  });

  const setupMockReads = (opts: {
    shipmentData?: any; soData?: any; soItemsSub?: any[];
    ledgerData?: any; journalStatus?: string | null;
  }) => {
    mocks.transaction.get.mockImplementation(async (target: any) => {
      if (target === returnRef) return { exists: false, data: () => null };
      if (target === shipRef) return { exists: !!opts.shipmentData, data: () => opts.shipmentData };
      if (target === soRef) return { exists: !!opts.soData, data: () => opts.soData };
      if (target === ledgerRef) return { exists: !!opts.ledgerData, data: () => opts.ledgerData };
      if (target === whItemRef) return { exists: true, data: () => ({ quantity: 50 }) };
      if (target?._isJournalQuery) {
        if (!opts.journalStatus) return { empty: true, docs: [] };
        return { empty: false, docs: [{ data: () => ({ status: opts.journalStatus }) }] };
      }
      return { exists: false, empty: true, docs: opts.soItemsSub || [] };
    });
  };

  it('정상 반품 시 재고 증가, 수주 복원, 출하 갱신, 원장 및 전표를 한 트랜잭션으로 처리한다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        total_amount: 110000, supply_amount: 100000, vat: 10000,
        items: [{ item_id: 'ITEM-1', item_name: '부품A', qty: 10, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1' }],
      },
      soData: { branch_id: 'HQ', status: 'SHIPPED', items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 10, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 100000, vat: 10000 },
      journalStatus: 'POSTED',
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: '파손', restock: true, items: [{ item_id: 'ITEM-1', qty: 3 }] };
    const hash = computeRequestHash(payload);
    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });

    expect(result.returnId).toBe('SR_KEY1');
    expect(result.supply_amount).toBe(30000);
    expect(result.vat).toBe(3000);
    expect(result.restocked).toBe(true);
    expect(result.journalCreated).toBe(true);
    expect(result.salesOrderStatus).toBe('PARTIALLY_SHIPPED');

    // 재고 업데이트 및 수주 업데이트 확인
    const whUpd = writtenUpdates.find((u) => u.ref === whItemRef);
    expect(whUpd?.data.quantity).toBe(53);
    const soUpd = writtenUpdates.find((u) => u.ref === soRef);
    expect(soUpd?.data.status).toBe('PARTIALLY_SHIPPED');
    expect(soUpd?.data.items[0].shipped_qty).toBe(7);
    expect(soUpd?.data.items[0].remaining_qty).toBe(3);
  });

  it('수주 shipped_qty보다 많은 수량을 반품하려 하면 409를 던지고 쓰기는 0회여야 한다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 1000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 2, remaining_qty: 3 }] },
      ledgerData: { supply_amount: 5000, vat: 500 },
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'DEFECT', restock: false, items: [{ item_id: 'ITEM-1', qty: 3 }] };
    const hash = computeRequestHash(payload);
    await expect(processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    })).rejects.toThrow('수주 출하량 하한 위반');

    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });

  it('원 전표가 DRAFT면 반품 전표도 DRAFT로 생성되고 월마감 검사는 건너뛴다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 1000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 5, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 5000, vat: 500 },
      journalStatus: 'DRAFT',
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'CHANGE_OF_MIND', restock: false, items: [{ item_id: 'ITEM-1', qty: 2 }] };
    const hash = computeRequestHash(payload);
    const res = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });

    expect(res.journalCreated).toBe(true);
    expect(mocks.assertMonthOpen).not.toHaveBeenCalled();
    const createdJournal = writtenSets.find((s) => s.data?.source === 'SALES_RETURN');
    expect(createdJournal?.data.status).toBe('DRAFT');
  });

  it('전량 반품 시 수주 상태는 WAITING_SHIPMENT로 복원된다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        items: [{ item_id: 'ITEM-1', qty: 10, unit_price: 1000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 10, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 10000, vat: 1000 },
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'CHANGE_OF_MIND', restock: false, items: [{ item_id: 'ITEM-1', qty: 10 }] };
    const hash = computeRequestHash(payload);
    const res = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });

    expect(res.salesOrderStatus).toBe('WAITING_SHIPMENT');
    const soUpd = writtenUpdates.find((u) => u.ref === soRef);
    expect(soUpd?.data.status).toBe('WAITING_SHIPMENT');
  });
});
