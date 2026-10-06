import { describe, it, expect, vi, beforeEach } from 'vitest';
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

describe('paymentProcessor', () => {
  let mockTransaction: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction = {
      get: vi.fn(),
      set: vi.fn(),
      update: vi.fn(),
    };

    mocks.runTransaction.mockImplementation(async (cb: any) => cb(createStrictTx(mockTransaction)));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue('mockDocRef'),
          }),
        }),
      }),
      runTransaction: mocks.runTransaction,
    });
  });

  describe('processSubscriptionPayment', () => {
    it('processedPayments/{paymentId} 문서가 이미 존재하면 Error("Already processed")를 던진다', async () => {
      mockTransaction.get.mockResolvedValue({ exists: true });

      const params = {
        pendingData: { company_code: 'COMP1', planType: 'BASIC', uid: 'user1', selectedPlan: 5 },
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate: new Date(),
      };

      await expect(processSubscriptionPayment(params)).rejects.toThrow('Already processed');
    });

    it('신규 결제(isRenewal이 falsy)이고 PendingPayments 상태가 이미 SUCCESS이면 Error("Already processed")를 던진다', async () => {
      // First get: processedDoc (exists: false), Second get: pDoc (status: SUCCESS)
      mockTransaction.get
        .mockResolvedValueOnce({ exists: false })
        .mockResolvedValueOnce({ data: () => ({ status: 'SUCCESS' }) });

      const params = {
        pendingData: { company_code: 'COMP1', planType: 'BASIC', uid: 'user1', selectedPlan: 5, isRenewal: false },
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate: new Date(),
      };

      await expect(processSubscriptionPayment(params)).rejects.toThrow('Already processed');
    });

    it('정기 갱신(isRenewal === true)이면 PendingPayments 조회를 스킵하고 갱신 작업을 수행한다', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false }) // processedDoc
                         .mockResolvedValueOnce({ exists: false }) // processedDoc again
                         .mockResolvedValueOnce({ exists: true, data: () => ({}) }); // companyDoc

      const endDate = new Date();
      const params = {
        pendingData: { company_code: 'COMP1', planType: 'BASIC', uid: 'user1', selectedPlan: 5, isRenewal: true },
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate,
      };

      await processSubscriptionPayment(params);

      // PendingPayments get was NOT called (transaction.get was called 3 times total: processedDoc x2, companyDoc)
      expect(mockTransaction.get).toHaveBeenCalledTimes(3);
      expect(mockTransaction.update).toHaveBeenCalledTimes(2); // Companies and Users update
      expect(mockTransaction.set).toHaveBeenCalledTimes(2); // processedPayments set, payments set
    });

    it('planType 미지정 갱신은 COMPANY_5 로 강제하지 않고 기존 planType 을 건드리지 않는다 (2차 3번)', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false })
                         .mockResolvedValueOnce({ exists: false })
                         .mockResolvedValueOnce({ exists: true, data: () => ({}) });

      const endDate = new Date();
      const params = {
        pendingData: { company_code: 'COMP1', uid: 'user1', selectedPlan: 5, isRenewal: true }, // planType missing
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate,
      };

      await processSubscriptionPayment(params);

      // 갱신 update 에 planType 을 쓰지 않는다(COMPANY_5 기본값·maxStaff 5 고정 삭제)
      const companyUpdateArg = mockTransaction.update.mock.calls[0][1];
      expect(companyUpdateArg.planType).toBeUndefined();
      expect(companyUpdateArg).not.toHaveProperty('maxStaff');
      expect(companyUpdateArg.subscriptionStatus).toBe('ACTIVE');
    });

    it('nextPaymentId가 전달된 경우에만 next_payment_id가 기록된다', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false }) // processedDoc
                         .mockResolvedValueOnce({ exists: false }) // processedDoc again
                         .mockResolvedValueOnce({ exists: true, data: () => ({}) }); // companyDoc

      const endDate = new Date();
      const params = {
        pendingData: { company_code: 'COMP1', planType: 'PRO', uid: 'user1', selectedPlan: 10, isRenewal: true },
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 40000,
        endDate,
        nextPaymentId: 'next_pay_456',
      };

      await processSubscriptionPayment(params);

      const companyUpdateArg = mockTransaction.update.mock.calls[0][1];
      expect(companyUpdateArg.next_payment_id).toBe('next_pay_456');
    });
  });
});
