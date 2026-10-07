import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));

import { handleInboundCheck } from './shipments';

describe('handleInboundCheck branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];
  let transaction: any, adminDb: any, companyRef: any;
  const whRef = { id: 'WH-1' }, poRef = { id: 'PO-PENDING', collection: vi.fn() };
  const inboundRef = { id: 'INB-1' }, whItemRef = { id: 'ITEM-1' }, invTxRef = { id: 'INV-TX-1' };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
      update: vi.fn((ref, data) => { writes.push({ ref, data }); }),
      delete: vi.fn(),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) })),
          })),
          get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        })),
      })),
    };
    poRef.collection.mockImplementation(() => ({ id: 'po-items-sub' }));
    companyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'PurchaseOrders') return { doc: vi.fn(() => poRef) };
        if (name === 'InboundOrders') return { doc: vi.fn(() => inboundRef) };
        if (name === 'Inventory_Transactions') return { doc: vi.fn(() => invTxRef) };
        if (name === 'Inventory_Lists') return { doc: vi.fn(() => whRef) };
        if (name === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whItemRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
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
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'SUPP-1', ...poData }) };
      if (ref?.id === 'po-items-sub') {
        return {
          empty: false,
          docs: [{ id: 'ITEM-1', ref: { id: 'r_ITEM-1' }, data: () => ({ item_id: 'ITEM-1', item_name: '테스트부품', quantity: 10, received_qty: 0, unit_price: 1000 }) }],
        };
      }
      if (ref === whItemRef) return { exists: true, data: () => ({ quantity: 10, item_name: '테스트부품' }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: 'PO-PENDING', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 10, defect_qty: 0 }], ...payloadOverrides },
    companyRef, adminDb, uid: 'user-checker', company_code: 'COMP-A',
  });

  it('(a) 작성자 branch_uid B1 (원천 없음) → branch_uid B1', async () => {
    setupReads({}, 'B1');
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);

    const inbWrite = writes.find(w => w.ref === inboundRef);
    expect(inbWrite).toBeDefined();
    expect(inbWrite!.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupReads({});
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);

    const inbWrite = writes.find(w => w.ref === inboundRef);
    expect(inbWrite).toBeDefined();
    expect(inbWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupReads({}, 'B1');
    const res = await handleInboundCheck(getCtx({ branch_uid: 'X' }) as any);
    expect(res.status).toBe(200);

    const inbWrite = writes.find(w => w.ref === inboundRef);
    expect(inbWrite).toBeDefined();
    expect(inbWrite!.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → PO branch_uid B2', async () => {
    setupReads({ branch_uid: 'B2' }, 'B1');
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);

    const inbWrite = writes.find(w => w.ref === inboundRef);
    expect(inbWrite).toBeDefined();
    expect(inbWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (CANCELLED 발주) → 쓰기 0', async () => {
    setupReads({ status: 'CANCELLED' }, 'B1');
    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(409);
    expect(writes).toHaveLength(0);
  });
});
