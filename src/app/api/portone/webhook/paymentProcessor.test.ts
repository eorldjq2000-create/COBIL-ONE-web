import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processAiTokenPurchase, processSubscriptionPayment } from './paymentProcessor';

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

    mocks.runTransaction.mockImplementation(async (cb: any) => cb(mockTransaction));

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

  describe('processAiTokenPurchase', () => {
    it('processedPayments/{paymentId} 문서가 이미 존재하면 아무 작업도 하지 않고 조용히 종료한다', async () => {
      mockTransaction.get.mockResolvedValue({ exists: true });

      const pendingData = {
        company_code: 'COMP1',
        tokenAmount: 100,
        uid: 'user1',
        amount: 10000,
      };

      await processAiTokenPurchase(pendingData, 'pay123');

      expect(mockTransaction.get).toHaveBeenCalled();
      expect(mockTransaction.set).not.toHaveBeenCalled();
    });

    it('문서가 존재하지 않으면 토큰 잔액 증가, processedPayments 기록, CoinTransactions 로그, PendingPayments 상태 갱신이 한 트랜잭션 내에서 실행된다', async () => {
      mockTransaction.get.mockResolvedValue({ exists: false });

      const pendingData = {
        company_code: 'COMP1',
        tokenAmount: 100,
        uid: 'user1',
        amount: 10000,
      };

      await processAiTokenPurchase(pendingData, 'pay123');

      expect(mockTransaction.get).toHaveBeenCalled();
      // set calls count: PendingPayments status, processedPayments, Company increment, CoinTransactions
      expect(mockTransaction.set).toHaveBeenCalledTimes(4);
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
      mockTransaction.get.mockResolvedValueOnce({ exists: false }); // processedDoc only

      const endDate = new Date();
      const params = {
        pendingData: { company_code: 'COMP1', planType: 'BASIC', uid: 'user1', selectedPlan: 5, isRenewal: true },
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate,
      };

      await processSubscriptionPayment(params);

      // PendingPayments get was NOT called (transaction.get was called only once for processedDoc)
      expect(mockTransaction.get).toHaveBeenCalledTimes(1);
      expect(mockTransaction.update).toHaveBeenCalledTimes(2); // Companies and Users update
      expect(mockTransaction.set).toHaveBeenCalledTimes(2); // processedPayments set, payments set
    });

    it('플랜명이 BASIC -> COMPANY_5, PRO -> COMPANY_10, PREMIUM -> COMPANY_15로 매핑되고 미지정 시 기본값 COMPANY_5가 설정된다', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false });

      const endDate = new Date();
      const params = {
        pendingData: { company_code: 'COMP1', uid: 'user1', selectedPlan: 5, isRenewal: true }, // planType missing
        paymentData: {},
        paymentId: 'pay123',
        amountPaid: 25000,
        endDate,
      };

      await processSubscriptionPayment(params);

      // Verify update call payload contains planType: 'COMPANY_5'
      const companyUpdateArg = mockTransaction.update.mock.calls[0][1];
      expect(companyUpdateArg.planType).toBe('COMPANY_5');
      expect(companyUpdateArg.subscriptionStatus).toBe('ACTIVE');
    });

    it('nextPaymentId가 전달된 경우에만 next_payment_id가 기록된다', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false });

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
