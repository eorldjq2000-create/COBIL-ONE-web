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

describe('services/sales/salesReturn - DELIVERED & Status Compatibility', () => {
  const shipRef = { id: 'SH-1' }, soRef = { id: 'SO-1', collection: vi.fn(() => ({})) };
  const returnRef = { id: 'SR_KEY1' }, ledgerRef = { id: 'SALE_SH-1' }, whItemRef = { id: 'WH-ITEM-1' };
  let writtenSets: any[] = [], writtenUpdates: any[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = [];
    writtenUpdates = [];
    mocks.transaction.set.mockImplementation((ref: any, data: any) => writtenSets.push({ ref, data }));
    mocks.transaction.update.mockImplementation((ref: any, data: any) => writtenUpdates.push({ ref, data }));

    const createDocMock = (id?: string): any => {
      if (id === 'SH-1') return shipRef;
      if (id === 'SO-1') return soRef;
      if (id === 'SALE_SH-1') return ledgerRef;
      if (id === 'SR_KEY1') return returnRef;
      if (id === 'WH-ITEM-1') return whItemRef;
      return { id: id || 'doc-id', collection: vi.fn(() => createColMock()), delete: vi.fn(async () => {}) };
    };
    const createColMock = (): any => ({
      doc: vi.fn((id?: string) => createDocMock(id)),
      where: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => ({ _isJournalQuery: true })),
        })),
      })),
    });

    mocks.collection.mockImplementation((name: string) => createColMock());
  });

  const setupMockReads = (opts: { shipmentData?: any; soData?: any; ledgerData?: any; journalStatus?: string | null }) => {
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
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('DELIVERED 출하 건의 반품 요청이 성공한다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'DELIVERED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        total_amount: 55000, supply_amount: 50000, vat: 5000,
        items: [{ item_id: 'ITEM-1', item_name: '상품1', qty: 5, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1' }],
      },
      soData: { branch_id: 'HQ', status: 'DELIVERED', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 5, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 50000, vat: 5000 },
      journalStatus: 'POSTED',
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: '배송 후 파손 발견', restock: true, items: [{ item_id: 'ITEM-1', qty: 2 }] };
    const hash = computeRequestHash(payload);
    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '담당자', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });

    expect(result.returnId).toBe('SR_KEY1');
    expect(result.supply_amount).toBe(20000);
    expect(result.vat).toBe(2000);
    expect(result.total_amount).toBe(22000);
    expect(writtenUpdates.length).toBeGreaterThan(0);
  });

  it('READY 출하 건의 반품 요청은 409 NOT_RETURNABLE 오류가 발생하고 쓰기가 없다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'READY', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 10000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', status: 'APPROVED', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 0, remaining_qty: 5 }] },
      ledgerData: { supply_amount: 50000, vat: 5000 },
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'CANCEL', memo: '출하 전 취소', restock: false, items: [{ item_id: 'ITEM-1', qty: 1 }] };
    const hash = computeRequestHash(payload);

    await expect(processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '담당자', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    })).rejects.toMatchObject({ status: 409, code: 'NOT_RETURNABLE' });

    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('status 필드 없이 status_history만 SHIPPED인 옛 출하 문서도 정상 반품 처리된다', async () => {
    setupMockReads({
      shipmentData: {
        // status 누락
        status_history: [{ status: 'READY', at: '2026-10-01' }, { status: 'SHIPPED', at: '2026-10-02' }],
        sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        total_amount: 22000, supply_amount: 20000, vat: 2000,
        items: [{ item_id: 'ITEM-1', item_name: '레거시품목', qty: 2, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1' }],
      },
      soData: { branch_id: 'HQ', status: 'SHIPPED', items: [{ item_id: 'ITEM-1', quantity: 2, shipped_qty: 2, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 20000, vat: 2000 },
      journalStatus: 'POSTED',
    });

    const payload = { shipmentId: 'SH-1', reason_code: 'DEFECTIVE', memo: '하자', restock: true, items: [{ item_id: 'ITEM-1', qty: 1 }] };
    const hash = computeRequestHash(payload);
    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '담당자', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });

    expect(result.returnId).toBe('SR_KEY1');
    expect(result.supply_amount).toBe(10000);
    expect(result.vat).toBe(1000);
    expect(writtenUpdates.length).toBeGreaterThan(0);
  });
});
