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

describe('salesReturn branch_uid (BR-D4)', () => {
  const shipRef = { id: 'SH-1', _col: 'Shipments' };
  const returnRef = { id: 'SR_KEY1', _col: 'SalesReturns' };
  const soRef = { id: 'SO-1', _col: 'SalesOrders', collection: vi.fn(() => ({ id: 'SO-1-Items' })) };
  const ledgerRef = { id: 'SALE_SH-1', _col: 'Client_Ledger' };
  const whItemRef = { id: 'WH-ITEM-1', _col: 'Items' };
  let writtenSets: any[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = [];
    mocks.transaction.set.mockImplementation((ref: any, data: any) => writtenSets.push({ ref, data }));
    mocks.transaction.update.mockImplementation(() => {});

    const createDocMock = (id?: string): any => {
      if (id === 'SH-1') return shipRef;
      if (id === 'SO-1') return soRef;
      if (id === 'SALE_SH-1') return ledgerRef;
      if (id === 'SR_KEY1') return returnRef;
      if (id === 'WH-ITEM-1') return whItemRef;
      const d: any = { id: id || 'doc-id' };
      d.collection = vi.fn((sub: string) => createColMock(sub));
      return d;
    };
    const createColMock = (_sub: string): any => ({
      doc: vi.fn((id?: string) => createDocMock(id)),
      where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ _isJournalQuery: true })) })) })),
    });

    mocks.collection.mockImplementation((name: string) => createColMock(name));
  });

  const setupMockReads = (opts: { shipmentData?: any; soData?: any }) => {
    mocks.transaction.get.mockImplementation(async (target: any) => {
      if (target === returnRef) return { exists: false, data: () => null };
      if (target === shipRef) return { exists: !!opts.shipmentData, data: () => opts.shipmentData };
      if (target === soRef) return { exists: !!opts.soData, data: () => opts.soData };
      if (target === ledgerRef) return { exists: true, data: () => ({ supply_amount: 10000, vat: 1000 }) };
      if (target === whItemRef) return { exists: true, data: () => ({ quantity: 50 }) };
      if (target?._isJournalQuery) return { empty: true, docs: [] };
      return { exists: false, empty: true, docs: [] };
    });
  };

  const baseShipment = {
    status: 'SHIPPED', sales_order_id: 'SO-1', warehouse_id: 'WH-1', branch_id: 'HQ',
    total_amount: 11000, supply_amount: 10000, vat: 1000,
    items: [{ item_id: 'ITEM-1', item_name: '부품A', qty: 10, unit_price: 1000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1' }],
  };
  const baseSo = {
    items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 10, remaining_qty: 0 }],
  };
  const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: true, items: [{ item_id: 'ITEM-1', qty: 2 }] };

  it('(a) 작성자 branch_uid B1 (원 출하 지점 없음) → branch_uid B1', async () => {
    setupMockReads({ shipmentData: { ...baseShipment }, soData: { ...baseSo } });
    await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      userData: { branch_uid: 'B1' },
      idempotencyKey: 'KEY1', requestHash: computeRequestHash(payload), payload,
    });

    const retSet = writtenSets.find(s => s.ref === returnRef);
    expect(retSet).toBeDefined();
    expect(retSet.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupMockReads({ shipmentData: { ...baseShipment }, soData: { ...baseSo } });
    await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-2', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      userData: {},
      idempotencyKey: 'KEY1', requestHash: computeRequestHash(payload), payload,
    });

    const retSet = writtenSets.find(s => s.ref === returnRef);
    expect(retSet).toBeDefined();
    expect(retSet.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupMockReads({ shipmentData: { ...baseShipment }, soData: { ...baseSo } });
    const payloadWithX = { ...payload, branch_uid: 'X' };
    await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-3', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      userData: { branch_uid: 'B1' },
      idempotencyKey: 'KEY1', requestHash: computeRequestHash(payloadWithX), payload: payloadWithX,
    });

    const retSet = writtenSets.find(s => s.ref === returnRef);
    expect(retSet).toBeDefined();
    expect(retSet.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → 원 출하 branch_uid B2', async () => {
    setupMockReads({ shipmentData: { ...baseShipment, branch_uid: 'B2' }, soData: { ...baseSo } });
    await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-4', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      userData: { branch_uid: 'B1' },
      idempotencyKey: 'KEY1', requestHash: computeRequestHash(payload), payload,
    });

    const retSet = writtenSets.find(s => s.ref === returnRef);
    expect(retSet).toBeDefined();
    expect(retSet.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (수주 출하량 초과 반품) → 쓰기 0', async () => {
    setupMockReads({
      shipmentData: { ...baseShipment },
      soData: { items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 1, remaining_qty: 9 }] },
    });
    await expect(processSalesReturn({
      company_code: 'COMP-1', uid: 'user-5', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      userData: { branch_uid: 'B1' },
      idempotencyKey: 'KEY1', requestHash: computeRequestHash(payload), payload,
    })).rejects.toThrow();

    expect(writtenSets).toHaveLength(0);
  });
});
