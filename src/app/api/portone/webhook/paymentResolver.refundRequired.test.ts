import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { resolvePendingPayment } from './paymentResolver';

describe('resolvePendingPayment refundRequired cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const basePending = (type = 'subscription') => ({
    type,
    uid: 'user-1',
    company_code: 'COMP-A',
    amount: 50000,
    amount_source: 'server',
    status: 'PENDING',
    expires_at: new Date(Date.now() + 1800000),
  });

  it('1. 구독: PAID 인데 AMOUNT_MISMATCH 시 AMOUNT_MISMATCH_REFUND_REQUIRED 기록', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => basePending('subscription'),
          }),
          update: updateMock,
        })),
      })),
    });

    const paymentData = {
      status: 'PAID',
      currency: 'KRW',
      amount: { total: 30000 },
      customer: { id: 'user-1' },
    };

    const res = await resolvePendingPayment('pay-mismatch', paymentData, 30000);
    expect(res.errorResponse?.status).toBe(400);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'AMOUNT_MISMATCH_REFUND_REQUIRED',
        portone_status: 'PAID',
      })
    );
  });

  it('2. 구독: PAID 인데 FORBIDDEN_USER 시 거부(403) 및 pending 쓰기 0, DLQ 1건', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    const createMock = vi.fn().mockResolvedValue({});
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => basePending('subscription'),
          }),
          update: updateMock,
          create: createMock,
          set: vi.fn(),
        })),
      })),
    });

    const paymentData = {
      status: 'PAID', currency: 'KRW', amount: { total: 50000 }, customer: { id: 'wrong-user' },
    };

    const res = await resolvePendingPayment('pay-forbidden', paymentData, 50000);
    expect(res.errorResponse?.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('3. 구독: PAID 인데 INVALID_CURRENCY 시 INVALID_CURRENCY_REFUND_REQUIRED 기록', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => basePending('subscription'),
          }),
          update: updateMock,
        })),
      })),
    });

    const paymentData = {
      status: 'PAID',
      currency: 'USD',
      amount: { total: 50000 },
      customer: { id: 'user-1' },
    };

    const res = await resolvePendingPayment('pay-currency', paymentData, 50000);
    expect(res.errorResponse?.status).toBe(400);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'INVALID_CURRENCY_REFUND_REQUIRED',
        portone_status: 'PAID',
      })
    );
  });

  it('4. AI 토큰: PAID 인데 AMOUNT_MISMATCH 시 AMOUNT_MISMATCH_REFUND_REQUIRED 기록', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => basePending('ai_token_purchase'),
          }),
          update: updateMock,
        })),
      })),
    });

    const paymentData = {
      status: 'PAID',
      currency: 'KRW',
      amount: { total: 20000 },
      customer: { id: 'user-1' },
    };

    const res = await resolvePendingPayment('token-mismatch', paymentData, 20000);
    expect(res.errorResponse?.status).toBe(400);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'AMOUNT_MISMATCH_REFUND_REQUIRED',
        portone_status: 'PAID',
      })
    );
  });

  it('5. AI 토큰: PAID 인데 통화 또는 고객 불일치 시 공용 검증 함수를 통해 *_REFUND_REQUIRED 기록', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => basePending('ai_token_purchase'),
          }),
          update: updateMock,
        })),
      })),
    });

    const paymentData = {
      status: 'PAID',
      currency: 'USD',
      amount: { total: 50000 },
      customer: { id: 'user-1' },
    };

    const res = await resolvePendingPayment('token-currency', paymentData, 50000);
    expect(res.errorResponse?.status).toBe(400);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'INVALID_CURRENCY_REFUND_REQUIRED',
        portone_status: 'PAID',
      })
    );
  });
});
