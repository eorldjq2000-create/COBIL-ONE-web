import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), assertMonthOpen = vi.fn();
  const generateDocNumber = vi.fn(async () => 'SR-20261003-0002');
  const logWORMEvent = vi.fn(async () => ({ logId: 'w-1' }));
  return { transaction, runTransaction, doc, collection, assertMonthOpen, generateDocNumber, logWORMEvent, db: { collection, runTransaction } };
});

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: mocks.assertMonthOpen,
  AccountingMonthLockedError: class extends Error { readonly status = 409; },
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS') } }));

import { processSalesReturn } from './salesReturn';
import { calculateReturnAmounts } from './returnAmounts';
import { buildReturnLedger, buildSalesReturnJournal } from './clientLedger';

describe('salesReturn 2차 수정 검증 (fix2)', () => {
  const shipRef = { id: 'SH-1', path: 'Companies/C1/Shipments/SH-1' };
  const soRef = { id: 'SO-1', path: 'Companies/C1/SalesOrders/SO-1', collection: vi.fn() };
  const ledgerRef = { id: 'SALE_SH-1', path: 'Companies/C1/clientReceivables/SALE_SH-1' };
  const returnRef = { id: 'SR_K1', path: 'Companies/C1/SalesReturns/SR_K1' };
  const whItem1Ref = { id: 'WH-SAME', path: 'Companies/C1/Lists/WH-1/Items/WH-SAME' };
  let writtenSets: any[] = [], writtenUpdates: any[] = [];

  const setupMocks = (cfg: { ship?: any; so?: any; ledger?: any; jDoc?: any; whQty?: number }) => {
    writtenSets = []; writtenUpdates = [];
    mocks.transaction.set.mockImplementation((ref: any, data: any) => writtenSets.push({ ref, data }));
    mocks.transaction.update.mockImplementation((ref: any, data: any) => writtenUpdates.push({ ref, data }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === returnRef) return { exists: false };
      if (ref === shipRef) return { exists: true, data: () => cfg.ship };
      if (ref === soRef) return { exists: true, data: () => cfg.so };
      if (ref === ledgerRef) return { exists: !!cfg.ledger, data: () => cfg.ledger };
      if (ref === whItem1Ref) return { exists: true, data: () => ({ quantity: cfg.whQty ?? 10 }) };
      if (ref?._isJournalQuery) return { empty: !cfg.jDoc, docs: cfg.jDoc ? [{ data: () => cfg.jDoc }] : [] };
      return { exists: false, empty: true, docs: [] };
    });

    const createCol = (name: string): any => ({
      doc: vi.fn((id?: string) => {
        if (id === 'SH-1') return shipRef;
        if (id === 'SO-1') return soRef;
        if (id === 'SALE_SH-1') return ledgerRef;
        if (id === 'SR_K1') return returnRef;
        if (id === 'WH-SAME') return whItem1Ref;
        return { id: id || 'doc', path: `Companies/C1/${name}/${id}`, collection: (sub: string) => createCol(sub), delete: vi.fn(async () => {}) };
      }),
      where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ _isJournalQuery: true })) })) })),
    });
    mocks.collection.mockImplementation(createCol);
    soRef.collection.mockImplementation(() => ({ empty: true, docs: [] }));
  };

  beforeEach(() => { vi.clearAllMocks(); mocks.assertMonthOpen.mockResolvedValue(undefined); });

  it('1. 빈 지점: 수주·출하 지점 모두 빈 값일 때 본사 사용자는 성공, 지점 사용자는 403 차단 및 쓰기 0', async () => {
    const baseShip = { status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: '', items: [{ item_id: 'I-1', qty: 2, unit_price: 1000 }] };
    const baseSo = { order_number: 'SO-01', branch_id: '', items: [{ item_id: 'I-1', qty: 2, shipped_qty: 2 }] };
    const baseLedger = { supply_amount: 2000, vat: 200 };

    setupMocks({ ship: baseShip, so: baseSo, ledger: baseLedger });
    const resHq = await processSalesReturn({
      company_code: 'C1', uid: 'u1', userName: '본사직원', userRole: 'manager', userBranch: 'HQ',
      idempotencyKey: 'K1', requestHash: 'h1', payload: { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'I-1', qty: 1 }] },
    });
    expect(resHq.returnNo).toBe('SR-20261003-0002');
    expect(writtenSets.length).toBeGreaterThan(0);

    setupMocks({ ship: baseShip, so: baseSo, ledger: baseLedger });
    await expect(processSalesReturn({
      company_code: 'C1', uid: 'u2', userName: '지점직원', userRole: 'sales_rep', userBranch: 'BRANCH-BUSAN',
      idempotencyKey: 'K1', requestHash: 'h1', payload: { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'I-1', qty: 1 }] },
    })).rejects.toMatchObject({ status: 403 });
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });

  it('2. 금액 반올림: 소수 단가 3회 분할 반품 시 RETURN 합은 -1101, 401 차변 합은 1001', () => {
    const originalLedger = { supply_amount: 1001, vat: 100 };
    const allShipmentItems = [{ item_id: 'I-1', qty: 3, returned_qty: 0 }];

    const r1 = calculateReturnAmounts({
      originalLedger, prevReturnedSupply: 0, prevReturnedVat: 0,
      returnItems: [{ item_id: 'I-1', unit_price: 333.5, total_qty: 3, prev_returned_qty: 0, return_qty: 1 }],
      allShipmentItems,
    });
    expect(r1.supply_amount).toBe(334);
    expect(r1.vat).toBe(33);

    const r2 = calculateReturnAmounts({
      originalLedger, prevReturnedSupply: 334, prevReturnedVat: 33,
      returnItems: [{ item_id: 'I-1', unit_price: 333.5, total_qty: 3, prev_returned_qty: 1, return_qty: 1 }],
      allShipmentItems,
    });
    expect(r2.supply_amount).toBe(334);
    expect(r2.vat).toBe(33);

    const r3 = calculateReturnAmounts({
      originalLedger, prevReturnedSupply: 668, prevReturnedVat: 66,
      returnItems: [{ item_id: 'I-1', unit_price: 333.5, total_qty: 3, prev_returned_qty: 2, return_qty: 1 }],
      allShipmentItems: [{ item_id: 'I-1', qty: 3, returned_qty: 2 }],
    });
    expect(r3.is_full_return).toBe(true);
    expect(r3.supply_amount).toBe(333);
    expect(r3.vat).toBe(34);

    const l1 = buildReturnLedger({ returnId: 'R1', shipmentId: 'SH-1', clientId: 'C', clientName: 'N', supply: r1.supply_amount, vat: r1.vat, branchId: 'HQ', uid: 'u' });
    const l2 = buildReturnLedger({ returnId: 'R2', shipmentId: 'SH-1', clientId: 'C', clientName: 'N', supply: r2.supply_amount, vat: r2.vat, branchId: 'HQ', uid: 'u' });
    const l3 = buildReturnLedger({ returnId: 'R3', shipmentId: 'SH-1', clientId: 'C', clientName: 'N', supply: r3.supply_amount, vat: r3.vat, branchId: 'HQ', uid: 'u' });
    expect((l1?.data.amount || 0) + (l2?.data.amount || 0) + (l3?.data.amount || 0)).toBe(-1101);

    const j1 = buildSalesReturnJournal({ returnId: 'R1', shipmentId: 'SH-1', supply: r1.supply_amount, vat: r1.vat, status: 'POSTED', uid: 'u' });
    const j2 = buildSalesReturnJournal({ returnId: 'R2', shipmentId: 'SH-1', supply: r2.supply_amount, vat: r2.vat, status: 'POSTED', uid: 'u' });
    const j3 = buildSalesReturnJournal({ returnId: 'R3', shipmentId: 'SH-1', supply: r3.supply_amount, vat: r3.vat, status: 'POSTED', uid: 'u' });
    const d401_1 = j1?.lines.find((l) => l.account_code === '401')?.debit || 0;
    const d401_2 = j2?.lines.find((l) => l.account_code === '401')?.debit || 0;
    const d401_3 = j3?.lines.find((l) => l.account_code === '401')?.debit || 0;
    expect(d401_1 + d401_2 + d401_3).toBe(1001);
  });

  it('3. 수주 품목 대응: 반품 품목과 수주 품목이 정확히 1개 매칭되지 않으면 409 ORDER_ITEM_MISMATCH 및 쓰기 0', async () => {
    const ship = { status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', items: [{ item_id: 'I-X', qty: 1, unit_price: 1000 }] };
    const so = { order_number: 'SO-01', branch_id: 'HQ', items: [{ item_id: 'I-OTHER', qty: 1, shipped_qty: 1 }] };
    setupMocks({ ship, so, ledger: { supply_amount: 1000, vat: 100 } });

    await expect(processSalesReturn({
      company_code: 'C1', uid: 'u1', userName: '직원', userRole: 'manager', userBranch: 'HQ',
      idempotencyKey: 'K1', requestHash: 'h1', payload: { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'I-X', qty: 1 }] },
    })).rejects.toMatchObject({ status: 409, code: 'ORDER_ITEM_MISMATCH' });
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });

  it('4. 같은 재고 문서 재입고: 두 품목이 동일 inventory_item_id를 가질 때 수량 합산 1회 update', async () => {
    const ship = {
      status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', warehouse_id: 'WH-1',
      items: [
        { item_id: 'I-1', item_name: '품목1', qty: 2, unit_price: 1000, inventory_item_id: 'WH-SAME', inventory_list_id: 'WH-1' },
        { item_id: 'I-2', item_name: '품목2', qty: 3, unit_price: 1000, inventory_item_id: 'WH-SAME', inventory_list_id: 'WH-1' },
      ],
    };
    const so = {
      order_number: 'SO-01', branch_id: 'HQ',
      items: [{ item_id: 'I-1', qty: 2, shipped_qty: 2 }, { item_id: 'I-2', qty: 3, shipped_qty: 3 }],
    };
    setupMocks({ ship, so, ledger: { supply_amount: 5000, vat: 500 }, whQty: 10 });

    await processSalesReturn({
      company_code: 'C1', uid: 'u1', userName: '관리자', userRole: 'manager', userBranch: 'HQ',
      idempotencyKey: 'K1', requestHash: 'h1',
      payload: { shipmentId: 'SH-1', reason_code: 'WRONG_ITEM', restock: true, items: [{ item_id: 'I-1', qty: 2 }, { item_id: 'I-2', qty: 3 }] },
    });

    const whUpdates = writtenUpdates.filter((u) => u.ref === whItem1Ref);
    expect(whUpdates).toHaveLength(1);
    expect(whUpdates[0].data.quantity).toBe(15);

    const invTxs = writtenSets.filter((s) => s.data?.reason_code === 'RETURN');
    expect(invTxs).toHaveLength(2);
    expect(invTxs[0].data.quantity).toBe(2);
    expect(invTxs[1].data.quantity).toBe(3);
  });

  it('5. 원 전표 상태: REJECTED 원 전표+잠긴 달은 성공·전표 0, 상태 없음+잠긴 달은 409·쓰기 0', async () => {
    const ship = { status: 'SHIPPED', sales_order_id: 'SO-1', branch_id: 'HQ', items: [{ item_id: 'I-1', qty: 1, unit_price: 1000 }] };
    const so = { order_number: 'SO-01', branch_id: 'HQ', items: [{ item_id: 'I-1', qty: 1, shipped_qty: 1 }] };
    const ledger = { supply_amount: 1000, vat: 100 };

    const MonthLockedError = (await import('@/lib/finance/monthLock')).AccountingMonthLockedError;
    mocks.assertMonthOpen.mockRejectedValue(new MonthLockedError('2026-10'));
    setupMocks({ ship, so, ledger, jDoc: { status: 'REJECTED' } });

    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'I-1', qty: 1 }] };
    const resA = await processSalesReturn({
      company_code: 'C1', uid: 'u1', userName: '직원', userRole: 'manager', userBranch: 'HQ',
      idempotencyKey: 'K1', requestHash: 'h1', payload,
    });
    expect(resA.journalCreated).toBe(false);
    expect(writtenSets.some((s) => s.data?.source === 'SALES_RETURN')).toBe(false);

    setupMocks({ ship, so, ledger, jDoc: { status: undefined } });
    mocks.assertMonthOpen.mockRejectedValue(new MonthLockedError('2026-10'));
    await expect(processSalesReturn({
      company_code: 'C1', uid: 'u1', userName: '직원', userRole: 'manager', userBranch: 'HQ',
      idempotencyKey: 'K1', requestHash: 'h1', payload,
    })).rejects.toMatchObject({ status: 409 });
    expect(writtenSets).toHaveLength(0);
    expect(writtenUpdates).toHaveLength(0);
  });
});
