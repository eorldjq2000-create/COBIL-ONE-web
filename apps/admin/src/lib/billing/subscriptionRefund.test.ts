import { describe, it, expect, vi, beforeEach } from 'vitest';
import { approveSubscriptionRefund, rejectSubscriptionRefund, autoApproveOverdueConsumer } from './subscriptionRefund';
import { adminDb } from '@/lib/firebase-admin';
import * as portone from '@/lib/portone';

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(),
    runTransaction: vi.fn(),
  }
}));

vi.mock('@/lib/portone', () => ({
  getPaymentInfoV2: vi.fn(),
  cancelPaymentV2: vi.fn()
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  logAuditEvent: vi.fn()
}));

describe('subscriptionRefund', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects if reason is empty', async () => {
    const res = await rejectSubscriptionRefund({ email: 'test', uid: 'test' }, 'req1', '');
    expect(res.success).toBe(false);
    expect(res.status).toBe(400);
  });

  it('autoApproveOverdueConsumer calls approve for matching docs', async () => {
    const mockDocs = [{ id: 'req1' }, { id: 'req2' }];
    (adminDb.collection as any).mockReturnValue({
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: false, docs: mockDocs })
    });
    
    // We mock runTransaction to fail with NOT_FOUND to avoid deep mocking, just testing the loop
    (adminDb.runTransaction as any).mockRejectedValue(new Error('NOT_FOUND: Refund request not found.'));

    const res = await autoApproveOverdueConsumer(new Date());
    expect(res.success).toBe(true);
    // Since our deep mock throws NOT_FOUND, it counts as error
    expect(res.count).toBe(0);
    expect(res.errors.length).toBe(2);
  });
});
