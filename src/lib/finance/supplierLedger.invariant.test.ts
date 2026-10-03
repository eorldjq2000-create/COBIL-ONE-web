import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: true }),
}));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn(),
  resolveEntryStatus: vi.fn(),
}));

import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { recordPurchaseJournal } from '@/services/scm/scm-actions/purchaseJournal';
import { recordReturnJournal } from '@/services/scm/scm-actions/qualityHelpers';
import { handlePurchasePayment } from '@/services/scm/scm-actions/purchasePayment';
import { buildInboundPayable, buildReturnPayable, calculatePayableBalance } from './supplierLedger';

function setupHarness(defaultPostingStatus: 'POSTED' | 'DRAFT' = 'POSTED') {
  vi.mocked(getPostingMode).mockResolvedValue(defaultPostingStatus === 'POSTED' ? 'IMMEDIATE' : 'IMPORTANT_ONLY');
  vi.mocked(resolveEntryStatus).mockReturnValue(defaultPostingStatus);

  const store = {
    PurchaseOrders: new Map<string, any>(),
    supplierPayables: new Map<string, any>(),
    JournalEntries: new Map<string, any>(),
  };

  const getDoc = (c: string, id: string) => store[c as keyof typeof store]?.get(id);
  const setDoc = (c: string, id: string, d: any) => store[c as keyof typeof store]?.set(id, { ...d });
  const updateDoc = (c: string, id: string, u: any) =>
    store[c as keyof typeof store]?.set(id, { ...store[c as keyof typeof store]?.get(id), ...u });

  let hasWritten = false;
  const companyRef = {
    collection: (name: string) => ({
      doc: (id?: string) => ({ id: id || ('J_' + Math.random().toString(36).slice(2, 7)), _coll: name }),
      where: (field: string, op: string, val: any) => ({ _coll: name, field, op, val }),
    }),
  };

  const transaction = {
    get: vi.fn(async (target: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads before writes');
      if (target.field && target.op === '==' && target._coll) {
        const collMap = store[target._coll as keyof typeof store];
        const docs = Array.from(collMap.entries()).filter(([_, d]) => d[target.field] === target.val)
          .map(([id, d]) => ({ id, data: () => ({ ...d }) }));
        return { empty: docs.length === 0, docs };
      }
      const data = getDoc(target._coll, target.id);
      return { exists: Boolean(data), id: target.id, data: () => (data ? { ...data } : undefined) };
    }),
    set: vi.fn((ref: any, data: any) => { setDoc(ref._coll, ref.id, data); }),
    create: vi.fn((ref: any, data: any) => {
      if (getDoc(ref._coll, ref.id)) throw Object.assign(new Error('Already exists'), { code: 6 });
      setDoc(ref._coll, ref.id, data);
    }),
    update: vi.fn((ref: any, updates: any) => { updateDoc(ref._coll, ref.id, updates); }),
    delete: vi.fn((ref: any) => { store[ref._coll as keyof typeof store]?.delete(ref.id); }),
  };

  const adminDb = {
    runTransaction: vi.fn(async (cb: any) => {
      hasWritten = false;
      const staged: Array<() => void> = [];
      const txProxy = {
        get: transaction.get,
        set: (ref: any, data: any) => { hasWritten = true; staged.push(() => transaction.set(ref, data)); },
        create: (ref: any, data: any) => {
          hasWritten = true;
          if (getDoc(ref._coll, ref.id)) throw Object.assign(new Error('ALREADY_EXISTS'), { code: 6 });
          staged.push(() => transaction.create(ref, data));
        },
        update: (ref: any, u: any) => { hasWritten = true; staged.push(() => transaction.update(ref, u)); },
        delete: (ref: any) => { hasWritten = true; staged.push(() => transaction.delete(ref)); },
      };
      const res = await cb(txProxy);
      staged.forEach(fn => fn());
      return res;
    }),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) })) })),
    })),
  };

  return { store, companyRef, transaction, adminDb };
}

function get251NetCredit(journals: Map<string, any>): number {
  return Array.from(journals.values()).filter(j => j.status === 'POSTED').reduce((net, j) =>
    net + (j.lines || []).filter((l: any) => l.account_code === '251')
      .reduce((s: number, l: any) => s + (Number(l.credit) || 0) - (Number(l.debit) || 0), 0), 0);
}

function getLedgerBalance(payables: Map<string, any>): number {
  return calculatePayableBalance(Array.from(payables.values()));
}

describe('supplierLedger invariant tests (#20)', () => {
  it('Scenario POSTED: Inbound x2 -> Partial Payment -> Over-payment Rejection -> Cancel -> Re-pay -> Return', async () => {
    const { store, companyRef, transaction, adminDb } = setupHarness('POSTED');
    const uid = 'tester', poId = 'PO-INV-1', supplierId = 'SUP-A';
    store.PurchaseOrders.set(poId, {
      id: poId, total_amount: 150000, supplier_id: supplierId, status: 'APPROVED', payment_status: 'UNPAID',
    });
    const getCtx = (payload: any) => ({
      payload: { order_id: poId, ...payload }, companyRef, adminDb, uid, company_code: 'COMP-A', role: 'admin',
    });
    const addInbound = (inbId: string, jId: string, total: number) => {
      recordPurchaseJournal(companyRef.collection('JournalEntries').doc(jId), transaction,
        { uid, poId, inboundId: inbId, total, status: 'POSTED', supplierId });
      const inb = buildInboundPayable({ inboundId: inbId, poId, total, supplierId, uid, journalId: jId });
      if ('data' in inb) store.supplierPayables.set(inb.id, inb.data);
    };

    // 1. 입고 1 (100,000)
    addInbound('INB-1', 'J-INB-1', 100000);
    expect(getLedgerBalance(store.supplierPayables)).toBe(100000);
    expect(get251NetCredit(store.JournalEntries)).toBe(100000);

    // 2. 입고 2 (50,000)
    addInbound('INB-2', 'J-INB-2', 50000);
    expect(getLedgerBalance(store.supplierPayables)).toBe(150000);
    expect(get251NetCredit(store.JournalEntries)).toBe(150000);

    // 3. 부분 지급 1 (60,000)
    const pay1Res = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 60000 }) as any);
    expect(pay1Res.status).toBe(200);
    expect(getLedgerBalance(store.supplierPayables)).toBe(90000);
    expect(get251NetCredit(store.JournalEntries)).toBe(90000);

    // 4. 초과 지급 시도 (100,000 > 90,000 잔액) -> 409 및 쓰기 0회 불변
    const payablesCount = store.supplierPayables.size, journalsCount = store.JournalEntries.size;
    const overPayRes = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 100000 }) as any);
    expect(overPayRes.status).toBe(409);
    expect((await overPayRes.json()).code).toBe('PAYMENT_EXCEEDS_PAYABLE');
    expect(store.supplierPayables.size).toBe(payablesCount);
    expect(store.JournalEntries.size).toBe(journalsCount);
    expect(getLedgerBalance(store.supplierPayables)).toBe(90000);
    expect(get251NetCredit(store.JournalEntries)).toBe(90000);

    // 5. 지급 1 취소
    const cancelRes = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(cancelRes.status).toBe(200);
    expect(getLedgerBalance(store.supplierPayables)).toBe(150000);
    expect(get251NetCredit(store.JournalEntries)).toBe(150000);

    // 6. 재지급 (80,000)
    const repayRes = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 80000 }) as any);
    expect(repayRes.status).toBe(200);
    expect(getLedgerBalance(store.supplierPayables)).toBe(70000);
    expect(get251NetCredit(store.JournalEntries)).toBe(70000);

    // 7. 입고 후 반품 (20,000)
    recordReturnJournal(companyRef.collection('JournalEntries').doc('J-RET-1'), transaction,
      uid, 'RET-1', '입고 후 반품', 20000, 'POSTED', 'INB-1', poId);
    const ret = buildReturnPayable({ returnId: 'RET-1', poId, amount: 20000, supplierId, uid, journalId: 'J-RET-1' });
    if ('data' in ret) store.supplierPayables.set(ret.id, ret.data);
    expect(getLedgerBalance(store.supplierPayables)).toBe(50000);
    expect(get251NetCredit(store.JournalEntries)).toBe(50000);
  });

  it('Scenario DRAFT: verifies ledger balance = business event amounts independent of journal status', async () => {
    const { store, companyRef, transaction, adminDb } = setupHarness('DRAFT');
    const uid = 'tester', poId = 'PO-DRAFT-1', supplierId = 'SUP-B';
    store.PurchaseOrders.set(poId, {
      id: poId, total_amount: 150000, supplier_id: supplierId, status: 'APPROVED', payment_status: 'UNPAID',
    });
    const getCtx = (payload: any) => ({
      payload: { order_id: poId, ...payload }, companyRef, adminDb, uid, company_code: 'COMP-B', role: 'admin',
    });

    const addInbound = (inbId: string, jId: string, total: number) => {
      recordPurchaseJournal(companyRef.collection('JournalEntries').doc(jId), transaction,
        { uid, poId, inboundId: inbId, total, status: 'DRAFT', supplierId });
      const inb = buildInboundPayable({ inboundId: inbId, poId, total, supplierId, uid, journalId: jId });
      if ('data' in inb) store.supplierPayables.set(inb.id, inb.data);
    };

    addInbound('INB-1', 'J-INB-1', 100000);
    addInbound('INB-2', 'J-INB-2', 50000);

    const payRes = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 60000 }) as any);
    expect(payRes.status).toBe(200);

    // DRAFT 모드이므로 POSTED 251 순잔액은 0이지만 원장 잔액은 정확히 업무 금액 합(90,000)
    expect(get251NetCredit(store.JournalEntries)).toBe(0);
    expect(getLedgerBalance(store.supplierPayables)).toBe(90000);
  });
});
