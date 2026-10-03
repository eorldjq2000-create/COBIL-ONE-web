import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), assertMonthOpen = vi.fn();
  const generateDocNumber = vi.fn(async () => 'SR-20261003-0001');
  const logWORMEvent = vi.fn(async () => ({ logId: 'worm-1', wormHash: 'hash-1' }));
  const verifyUser = vi.fn(), checkWritePermission = vi.fn();
  class AccountingMonthLockedError extends Error {
    readonly status = 409;
    readonly code = 'ACCOUNTING_MONTH_LOCKED';
    constructor(msg: string) { super(msg); this.name = 'AccountingMonthLockedError'; }
  }
  return {
    transaction, runTransaction, doc, collection, assertMonthOpen,
    generateDocNumber, logWORMEvent, verifyUser, checkWritePermission,
    AccountingMonthLockedError, db: { collection, runTransaction },
  };
});

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: mocks.assertMonthOpen,
  AccountingMonthLockedError: mocks.AccountingMonthLockedError,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));

import { POST } from './route';
import { computeRequestHash } from '@/services/sales/returnDate';

describe('POST /api/sales/returns - returned_at Integration & Invariants', () => {
  const itemsSubRef = { id: 'SO-1-Items' };
  const soRef = { id: 'SO-1', collection: vi.fn((sub: string) => (sub === 'Items' ? itemsSubRef : {})) };
  const shipRef = { id: 'SH-1' }, returnRef = { id: 'SR_KEY-VALID-12345678' };
  const ledgerRef = { id: 'SALE_SH-1' }, whItemRef = { id: 'WH-ITEM-1' };
  let writtenSets: any[] = [], writtenUpdates: any[] = [];

  const reqPost = (body: any, headers: Record<string, string> = {}) =>
    POST(new NextRequest('http://localhost:3000/api/sales/returns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'KEY-VALID-12345678', ...headers },
      body: JSON.stringify(body),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = []; writtenUpdates = [];
    mocks.transaction.set.mockImplementation((ref: any, data: any) => writtenSets.push({ ref, data }));
    mocks.transaction.update.mockImplementation((ref: any, data: any) => writtenUpdates.push({ ref, data }));
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-001',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', user_name: '영업담당' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const createDocMock = (id?: string): any => {
      if (id === 'SH-1') return shipRef;
      if (id === 'SO-1') return soRef;
      if (id === 'SALE_SH-1') return ledgerRef;
      if (id === 'SR_KEY-VALID-12345678') return returnRef;
      if (id === 'WH-ITEM-1') return whItemRef;
      return { id: id || 'doc-id', collection: () => createColMock(), delete: async () => {} };
    };
    const createColMock = (): any => ({
      doc: (id?: string) => createDocMock(id),
      where: () => ({ where: () => ({ limit: () => ({ _isJournalQuery: true }) }) }),
    });
    mocks.collection.mockImplementation(() => createColMock());
  });

  const setupMockReads = (opts: {
    shipmentData?: any; soData?: any; soItemsSub?: any[];
    ledgerData?: any; journalStatus?: string | null; existingReturn?: any;
  }) => {
    mocks.transaction.get.mockImplementation(async (target: any) => {
      if (target === returnRef) return { exists: !!opts.existingReturn, data: () => opts.existingReturn };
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

  it('returned_at 지정 시 원장 occurred_at·전표 date·assertMonthOpen 인자가 그 날짜로 반영된다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        shipped_at: '2026-09-20', total_amount: 110000, supply_amount: 100000, vat: 10000,
        items: [{ item_id: 'ITEM-1', item_name: '부품A', qty: 10, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1' }],
      },
      soData: { branch_id: 'HQ', status: 'SHIPPED', items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 10, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 100000, vat: 10000 }, journalStatus: 'POSTED',
    });

    const res = await reqPost({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: true, returned_at: '2026-10-02',
      items: [{ item_id: 'ITEM-1', qty: 2 }],
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.returned_at).toBe('2026-10-02');
    expect(mocks.assertMonthOpen).toHaveBeenCalledWith(mocks.db, 'COMP-A', '2026-10-02', mocks.transaction);
    expect(writtenSets.find((w) => w.data?.type === 'RETURN')?.data.occurred_at).toBe('2026-10-02');
    expect(writtenSets.find((w) => w.data?.source === 'SALES_RETURN')?.data.date).toBe('2026-10-02');
    expect(writtenSets.find((w) => w.data?.return_id === 'SR_KEY-VALID-12345678')?.data.returned_at).toBe('2026-10-02');
  });

  it('잠긴 달의 환입일은 409를 반환하고 쓰기는 0회여야 한다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        shipped_at: '2026-08-01', total_amount: 55000, supply_amount: 50000, vat: 5000,
        items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 10000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 5, remaining_qty: 0 }] },
      ledgerData: { supply_amount: 50000, vat: 5000 }, journalStatus: 'POSTED',
    });
    mocks.assertMonthOpen.mockImplementation(() => {
      throw new mocks.AccountingMonthLockedError('2026-08월은 마감되었습니다.');
    });

    const res = await reqPost({
      shipmentId: 'SH-1', reason_code: 'CHANGE_OF_MIND', restock: false, returned_at: '2026-08-15',
      items: [{ item_id: 'ITEM-1', qty: 1 }],
    });
    expect(res.status).toBe(409);
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });

  it('같은 키에 다른 returned_at으로 재요청 시 409 IDEMPOTENCY_KEY_REUSED 반환 및 쓰기 0회여야 한다', async () => {
    const existingPayload = {
      shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: '', restock: false, returned_at: '2026-10-01',
      items: [{ item_id: 'ITEM-1', qty: 1 }],
    };
    const prevHash = computeRequestHash(existingPayload);
    setupMockReads({
      existingReturn: {
        return_id: 'SR_KEY-VALID-12345678', return_no: 'SR-0001', branch_id: 'HQ',
        request_hash: prevHash, returned_at: '2026-10-01', supply_amount: 10000, vat: 1000, total_amount: 11000,
      },
    });

    const res = await reqPost({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: '', restock: false, returned_at: '2026-10-02',
      items: [{ item_id: 'ITEM-1', qty: 1 }],
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });

  it('출하일 이전의 환입일은 400 INVALID_RETURN_DATE를 반환하고 쓰기는 0회여야 한다', async () => {
    setupMockReads({
      shipmentData: {
        status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
        shipped_at: '2026-09-25', items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 1000, returned_qty: 0 }],
      },
      soData: { branch_id: 'HQ', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 5, remaining_qty: 0 }] },
    });

    const res = await reqPost({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, returned_at: '2026-09-20',
      items: [{ item_id: 'ITEM-1', qty: 1 }],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_RETURN_DATE');
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });
});
