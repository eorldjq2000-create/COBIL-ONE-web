import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolvePendingPayment } from './paymentResolver';

const mockUpdate = vi.fn();
const mockPendingSnap = {
  exists: true,
  data: vi.fn(),
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue(mockPendingSnap),
        update: mockUpdate,
      })),
    })),
  })),
}));

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('paymentResolver - FAILED 후 PAID 가드', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('pending status FAILED 인데 webhook 이 PAID 이면 PAID_AFTER_FAILED_REFUND_REQUIRED 기록 후 200 반환', async () => {
    mockPendingSnap.data.mockReturnValue({
      status: 'FAILED',
      company_code: 'c1',
      uid: 'u1',
      amount: 50000,
    });

    const paymentData = {
      status: 'PAID',
      id: 'pay_failed_then_paid',
      amount: { total: 50000 },
      customer: { id: 'u1' },
    };

    const res = await resolvePendingPayment('pay_failed_then_paid', paymentData, 50000);

    expect(res.earlyResponse).toBeDefined();
    expect(res.earlyResponse?.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'PAID_AFTER_FAILED_REFUND_REQUIRED',
        error: 'PAID_AFTER_FAILED',
        portone_status: 'PAID',
      })
    );
    assertNoDotsOrUndefined(res);
  });

  it('이미 PAID_AFTER_FAILED_REFUND_REQUIRED 상태이면 즉시 200 earlyResponse 반환 (멱등성)', async () => {
    mockPendingSnap.data.mockReturnValue({
      status: 'PAID_AFTER_FAILED_REFUND_REQUIRED',
      company_code: 'c1',
      uid: 'u1',
      amount: 50000,
    });

    const paymentData = {
      status: 'PAID',
      id: 'pay_failed_then_paid',
      amount: { total: 50000 },
    };

    const res = await resolvePendingPayment('pay_failed_then_paid', paymentData, 50000);

    expect(res.earlyResponse).toBeDefined();
    expect(res.earlyResponse?.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
