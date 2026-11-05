import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { resolvePendingPayment } from './paymentResolver';

describe('paymentResolver fix2 tests (AI token bypass and webhook validation)', () => {
  let pendingData: any;
  let updateMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    updateMock = vi.fn();
    pendingData = {
      type: 'ai_token_purchase',
      paymentId: 'pay_token_1',
      tokenAmount: 500,
      amount: 5500,
      amount_source: 'server',
      status: 'PENDING',
      company_code: 'COMP_A',
      uid: 'user_1',
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => pendingData }),
          update: updateMock,
        })),
      })),
    });
  });

  const paidPortone = (amt: number, extra: any = {}) => ({
    status: 'PAID',
    currency: 'KRW',
    amount: { total: amt },
    customer: { id: 'user_1' },
    ...extra,
  });

  it('validates ai_token_purchase with shared validation and resolves successfully', async () => {
    const res = await resolvePendingPayment('pay_token_1', paidPortone(5500), 5500);
    expect(res.errorResponse).toBeUndefined();
    expect(res.pendingData).toBeDefined();
    expect(res.pendingData.type).toBe('ai_token_purchase');
    expect(res.pendingData.tokenAmount).toBe(500);
  });

  it('rejects ai_token_purchase with amount mismatch', async () => {
    const res = await resolvePendingPayment('pay_token_1', paidPortone(3000), 3000);
    expect(res.errorResponse).toBeDefined();
    expect(res.errorResponse?.status).toBe(400);
    expect(res.errorResponse?.error).toBe('Amount mismatch');
  });

  it('rejects ai_token_purchase with non-server amount_source', async () => {
    pendingData.amount_source = 'client';
    const res = await resolvePendingPayment('pay_token_1', paidPortone(5500), 5500);
    expect(res.errorResponse).toBeDefined();
    expect(res.errorResponse?.status).toBe(400);
    expect(res.errorResponse?.error).toBe('Invalid pending payment');
  });

  it('returns earlyResponse 200 for already processed ai_token_purchase', async () => {
    pendingData.status = 'SUCCESS';
    const res = await resolvePendingPayment('pay_token_1', paidPortone(5500), 5500);
    expect(res.earlyResponse).toBeDefined();
    expect(res.earlyResponse?.status).toBe(200);
    expect(res.earlyResponse?.message).toBe('Already processed payment');
  });

  it('marks PendingPayment with EXPIRED_PAID_REFUND_REQUIRED when paid after expiration', async () => {
    const subPending = {
      type: 'subscription',
      paymentId: 'pay_sub_expired',
      amount: 50000,
      amount_source: 'server',
      status: 'PENDING',
      company_code: 'COMP_A',
      uid: 'user_1',
      expires_at: new Date(Date.now() - 60000), // 1 min ago
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => subPending }),
          update: updateMock,
        })),
      })),
    });

    const res = await resolvePendingPayment('pay_sub_expired', {
      status: 'PAID',
      currency: 'KRW',
      amount: { total: 50000 },
      customer: { id: 'user_1' },
      paidAt: new Date().toISOString(), // paid after expires_at
    }, 50000);

    expect(res.errorResponse).toBeDefined();
    expect(res.errorResponse?.status).toBe(400);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EXPIRED_PAID_REFUND_REQUIRED', error: 'PAYMENT_EXPIRED' })
    );
  });
});
