import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));

import { handleCreatePostReceiptReturn } from './quality';

describe('quality handleCreatePostReceiptReturn branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];
  let transaction: any, adminDb: any, companyRef: any;

  const returnRef = { id: 'RET-NEW' }, poRef = { id: 'PO-001', collection: vi.fn() };
  const whRef = { id: 'WH-001' }, whItemRef = { id: 'ITEM-1' };
  const journalRef = { id: 'JRN-001' }, invTxRef = { id: 'INV-TX-001' };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
      update: vi.fn(),
      delete: vi.fn(),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(),
    };
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'Returns') return { doc: vi.fn(() => returnRef) };
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'Inventory_Lists') return { doc: vi.fn(() => whRef) };
        if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
        if (name === 'JournalEntries') return {
          doc: vi.fn(() => journalRef),
          where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ _q: 'PJ' })) })) })),
        };
        if (name === 'Lists') return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({ doc: vi.fn(() => whItemRef), where: vi.fn(() => ({ limit: vi.fn(() => ({ _q: 'SKU' })) })) })),
          })),
        };
        return { doc: vi.fn(() => ({ id: 'other' })) };
      }),
    };
  });

  const setupReads = (poData: any, userBranchUid?: string) => {
    adminDb.collection = vi.fn((c: string) => {
      if (c === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              exists: userBranchUid !== undefined,
              data: () => (userBranchUid ? { branch_uid: userBranchUid } : {}),
            }),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) })),
          })),
        })),
      };
    });

    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false }) };
      if (ref === whItemRef) return { exists: true, data: () => ({ quantity: 20, item_name: '부품' }) };
      if (ref === poRef) return {
        exists: true,
        data: () => ({ supplier_id: 'SUPP-1', items: [{ item_id: 'ITEM-1', unit_price: 1000 }], ...poData }),
      };
      if (ref?._q === 'PJ') return { empty: true, docs: [] };
      return { exists: false, empty: true, docs: [] };
    });
  };

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: {
      order_id: 'PO-001',
      item_id: 'ITEM-1',
      qty: 2,
      warehouse_id: 'WH-001',
      reason: '불량 반품',
      ...payloadOverrides,
    },
    companyRef, adminDb, uid: 'tester-uid', company_code: 'COMP-TEST',
  });

  it('(a) 작성자 branch_uid B1 (원천 없음) → branch_uid B1', async () => {
    setupReads({}, 'B1');
    const res = await handleCreatePostReceiptReturn(getCtx() as any);
    expect(res.status).toBe(200);

    const retWrite = writes.find(w => w.ref === returnRef);
    expect(retWrite).toBeDefined();
    expect(retWrite!.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupReads({});
    const res = await handleCreatePostReceiptReturn(getCtx() as any);
    expect(res.status).toBe(200);

    const retWrite = writes.find(w => w.ref === returnRef);
    expect(retWrite).toBeDefined();
    expect(retWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupReads({}, 'B1');
    const res = await handleCreatePostReceiptReturn(getCtx({ branch_uid: 'X' }) as any);
    expect(res.status).toBe(200);

    const retWrite = writes.find(w => w.ref === returnRef);
    expect(retWrite).toBeDefined();
    expect(retWrite!.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → PO branch_uid B2', async () => {
    setupReads({ branch_uid: 'B2' }, 'B1');
    const res = await handleCreatePostReceiptReturn(getCtx() as any);
    expect(res.status).toBe(200);

    const retWrite = writes.find(w => w.ref === returnRef);
    expect(retWrite).toBeDefined();
    expect(retWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (수량 0 반품) → 쓰기 0', async () => {
    setupReads({}, 'B1');
    const res = await handleCreatePostReceiptReturn(getCtx({ qty: 0 }) as any);
    expect(res.status).toBe(400);
    expect(writes).toHaveLength(0);
  });
});
