import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DELETE } from './route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/billing/billingOwner', () => ({ isBillingOwner: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('@/services/billing/subscriptionRefundRequest', () => ({
  cancelSubscriptionRefundRequest: vi.fn()
}));

import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { cancelSubscriptionRefundRequest } from '@/services/billing/subscriptionRefundRequest';

describe('refund-requests cancel route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('DELETE returns 200 on success', async () => {
    vi.mocked(verifyUser).mockResolvedValue({ uid: 'u1', userData: { role: 'master' } } as any);
    vi.mocked(isBillingOwner).mockReturnValue(true);
    vi.mocked(cancelSubscriptionRefundRequest).mockResolvedValue(true);
    const req = new NextRequest('http://localhost/', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ paymentId: 'p1' }) });
    expect(res.status).toBe(200);
  });
});
