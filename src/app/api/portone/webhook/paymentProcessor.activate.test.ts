import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processSubscriptionPayment } from './paymentProcessor';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => 'SERVER_TIMESTAMP',
    increment: (n: number) => `INCREMENT_${n}`,
  },
}));

describe('paymentProcessor - module activation and idempotency', () => {
  let mockTransaction: any;
  let processedDocState: { exists: boolean };
  let pendingDocState: { exists: boolean; status?: string };

  beforeEach(() => {
    vi.clearAllMocks();
    processedDocState = { exists: false };
    pendingDocState = { exists: true, status: 'PENDING' };

    mockTransaction = {
      get: vi.fn((ref: any) => {
        if (ref?._q) return Promise.resolve({ docs: [] });
        const p: string = ref?._path || '';
        if (p.includes('processedPayments')) return Promise.resolve({ exists: processedDocState.exists });
        if (p.startsWith('PendingPayments')) {
          return Promise.resolve({ exists: pendingDocState.exists, data: () => ({ status: pendingDocState.status }) });
        }
        if (p.startsWith('Companies') || p.startsWith('Users')) return Promise.resolve({ id: p.split('/').pop(), exists: true, data: () => ({}) });
        return Promise.resolve({ exists: false, data: () => ({}) });
      }),
      set: vi.fn(),
      update: vi.fn(),
    };

    mocks.runTransaction.mockImplementation(async (cb: any) => cb(createStrictTx(mockTransaction)));

    const refAt = (path: string): any => ({
      _path: path,
      collection: (sub: string) => ({ doc: (id: string) => refAt(`${path}/${sub}/${id}`), where: () => ({ _q: `${path}/${sub}` }) }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => ({
        doc: (docId: string) => refAt(`${colName}/${docId}`),
        where: () => ({ _q: colName }),
      }),
      runTransaction: mocks.runTransaction,
    });
  });

  it('① 신규 결제 → activeModules 에 선택 모듈 ACTIVE 가 반영된다', async () => {
    const fixedEndDate = new Date('2026-11-02T15:00:00.000Z');
    const params = {
      pendingData: {
        company_code: 'COMP_NEW',
        uid: 'user_new',
        planType: 'CUSTOM_MODULES',
        selectedModules: { core: true, scm: true, sales: false },
        isRenewal: false,
      },
      paymentData: { id: 'pay_new_01' },
      paymentId: 'pay_new_01',
      amountPaid: 30000,
      endDate: fixedEndDate,
    };

    await processSubscriptionPayment(params);

    expect(mockTransaction.update).toHaveBeenCalled();
    const companyUpdate = mockTransaction.update.mock.calls[1][1];
    expect(companyUpdate.activeModules).toBeDefined();
    expect(companyUpdate.activeModules.core).toEqual(
      expect.objectContaining({ status: 'ACTIVE' })
    );
    expect(companyUpdate.activeModules.scm).toEqual(
      expect.objectContaining({ status: 'ACTIVE' })
    );
    expect(companyUpdate.activeModules.sales).toBeUndefined();

    const paymentSet = mockTransaction.set.mock.calls[1][1];
    expect(paymentSet.purchased_modules).toEqual(['core', 'scm']);
  });

  it('② 갱신 결제 → activeModules 키가 update 객체에 포함되지 않는다', async () => {
    const fixedEndDate = new Date('2026-11-02T15:00:00.000Z');
    const params = {
      pendingData: {
        company_code: 'COMP_RENEW',
        uid: 'user_renew',
        planType: 'COMPANY_5',
        selectedModules: { core: true },
        isRenewal: true,
      },
      paymentData: { id: 'pay_renew_01' },
      paymentId: 'pay_renew_01',
      amountPaid: 25000,
      endDate: fixedEndDate,
    };

    await processSubscriptionPayment(params);

    const companyUpdate = mockTransaction.update.mock.calls[0][1];
    expect(companyUpdate).not.toHaveProperty('activeModules');
  });

  it('③ selectedPlan 없음 → update 객체에 maxStaff 키가 포함되지 않는다', async () => {
    const fixedEndDate = new Date('2026-11-02T15:00:00.000Z');
    const params = {
      pendingData: {
        company_code: 'COMP_NO_STAFF',
        uid: 'user_no_staff',
        planType: 'CUSTOM_MODULES',
        selectedModules: { core: true },
        isRenewal: false,
      },
      paymentData: { id: 'pay_staff_01' },
      paymentId: 'pay_staff_01',
      amountPaid: 15000,
      endDate: fixedEndDate,
    };

    await processSubscriptionPayment(params);

    const companyUpdate = mockTransaction.update.mock.calls[1][1];
    expect(companyUpdate).not.toHaveProperty('maxStaff');

    const userUpdate = mockTransaction.update.mock.calls[2][1];
    expect(userUpdate).not.toHaveProperty('maxStaff');
  });

  it('④ 같은 paymentId 두 번 호출 시 두 번째는 쓰기 0회(멱등성 유지)', async () => {
    const fixedEndDate = new Date('2026-11-02T15:00:00.000Z');
    const params = {
      pendingData: {
        company_code: 'COMP_DUP',
        uid: 'user_dup',
        selectedModules: { core: true },
        isRenewal: false,
      },
      paymentData: { id: 'pay_dup_01' },
      paymentId: 'pay_dup_01',
      amountPaid: 15000,
      endDate: fixedEndDate,
    };

    // First call succeeds
    await processSubscriptionPayment(params);
    const updatesFirst = mockTransaction.update.mock.calls.length;
    const setsFirst = mockTransaction.set.mock.calls.length;
    expect(updatesFirst).toBeGreaterThan(0);
    expect(setsFirst).toBeGreaterThan(0);

    // Second call: simulate processedDoc exists
    processedDocState.exists = true;
    mockTransaction.update.mockClear();
    mockTransaction.set.mockClear();

    await expect(processSubscriptionPayment(params)).rejects.toThrow('Already processed');
    expect(mockTransaction.update).toHaveBeenCalledTimes(0);
    expect(mockTransaction.set).toHaveBeenCalledTimes(0);
  });
});
