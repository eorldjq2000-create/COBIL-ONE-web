import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: vi.fn() }));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn().mockResolvedValue('IMMEDIATE'),
  resolveEntryStatus: vi.fn(() => 'POSTED'),
}));

import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { handlePurchasePayment } from './purchasePayment';

describe('purchasePayment branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];
  let transaction: any, adminDb: any, companyRef: any;
  const poRef = { id: 'PO-200' };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: true });
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
      create: vi.fn((ref, data) => { writes.push({ ref, data }); }),
      update: vi.fn(),
      delete: vi.fn(),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(),
    };
    companyRef = {
      collection: vi.fn((name: string) => ({
        doc: vi.fn((id?: string) => (name === 'PurchaseOrders' ? poRef : { id: id || 'JE-1' })),
        where: vi.fn(() => ({ id: 'payables-query' })),
      })),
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

    transaction.get.mockImplementation(async (target: any) => {
      if (target === poRef) {
        return {
          exists: true,
          data: () => ({ status: 'APPROVED', total_amount: 100000, supplier_id: 'SUPP-1', payment_status: 'UNPAID', ...poData }),
        };
      }
      return { exists: false, empty: false, docs: [{ id: 'PUR_1', data: () => ({ amount: 100000, type: 'PURCHASE' }) }] };
    });
  };

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: 'PO-200', paid: true, payment_amount: 40000, ...payloadOverrides },
    companyRef, adminDb, uid: 'buyer-1', company_code: 'COMP-1', role: 'admin',
  });

  it('(a) 작성자 branch_uid B1 (원천 없음) → branch_uid B1', async () => {
    setupReads({}, 'B1');
    const res = await handlePurchasePayment(getCtx() as any);
    expect(res.status).toBe(200);

    const jWrite = writes.find(w => w.data?.source === 'PURCHASE_PAYMENT');
    expect(jWrite).toBeDefined();
    expect(jWrite!.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupReads({});
    const res = await handlePurchasePayment(getCtx() as any);
    expect(res.status).toBe(200);

    const jWrite = writes.find(w => w.data?.source === 'PURCHASE_PAYMENT');
    expect(jWrite).toBeDefined();
    expect(jWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupReads({}, 'B1');
    const res = await handlePurchasePayment(getCtx({ branch_uid: 'X' }) as any);
    expect(res.status).toBe(200);

    const jWrite = writes.find(w => w.data?.source === 'PURCHASE_PAYMENT');
    expect(jWrite).toBeDefined();
    expect(jWrite!.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → PO branch_uid B2', async () => {
    setupReads({ branch_uid: 'B2' }, 'B1');
    const res = await handlePurchasePayment(getCtx() as any);
    expect(res.status).toBe(200);

    const jWrite = writes.find(w => w.data?.source === 'PURCHASE_PAYMENT');
    expect(jWrite).toBeDefined();
    expect(jWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (지급액 초과) → 쓰기 0', async () => {
    setupReads({}, 'B1');
    const res = await handlePurchasePayment(getCtx({ payment_amount: 200000 }) as any);
    expect(res.status).toBe(409);
    expect(writes).toHaveLength(0);
  });
});
