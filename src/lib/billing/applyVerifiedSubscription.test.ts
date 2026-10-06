import { describe, it, expect, vi } from 'vitest';
import { applyVerifiedSubscription } from './applyVerifiedSubscription';
import { Firestore } from 'firebase-admin/firestore';

vi.mock('./applySubscriptionPayment', () => ({
  applySubscriptionPayment: vi.fn().mockResolvedValue({ success: true }),
}));

describe('applyVerifiedSubscription', () => {
  it('should call runTransaction and applySubscriptionPayment', async () => {
    const mockDb = {
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockResolvedValue({ data: () => ({ subscription_end_date: new Date() }) }),
      })),
      collection: vi.fn().mockReturnThis(),
      doc: vi.fn().mockReturnThis(),
    } as unknown as Firestore;

    const result = await applyVerifiedSubscription(mockDb, {
      paymentId: 'test_payment',
      company_code: 'test_company',
      pendingData: { isRenewal: true },
      now: new Date(),
    });

    expect(result).toEqual({ success: true });
  });
});
