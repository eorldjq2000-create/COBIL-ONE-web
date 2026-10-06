import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST, GET } from './route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/billing/billingOwner', () => ({ isBillingOwner: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('@/services/billing/subscriptionRefundRequest', () => ({
  createSubscriptionRefundRequest: vi.fn(),
  listSubscriptionRefundRequests: vi.fn()
}));

import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { createSubscriptionRefundRequest, listSubscriptionRefundRequests } from '@/services/billing/subscriptionRefundRequest';

describe('refund-requests route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST returns 400 for missing idempotency key', async () => {
    vi.mocked(verifyUser).mockResolvedValue({ uid: 'u1', userData: { role: 'master' } } as any);
    vi.mocked(isBillingOwner).mockReturnValue(true);
    const req = new NextRequest('http://localhost/', { method: 'POST', body: JSON.stringify({ paymentId: 'p1' }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('POST returns 201 on success', async () => {
    vi.mocked(verifyUser).mockResolvedValue({ uid: 'u1', userData: { role: 'master' } } as any);
    vi.mocked(isBillingOwner).mockReturnValue(true);
    vi.mocked(createSubscriptionRefundRequest).mockResolvedValue({ alreadyExists: false, request: {} } as any);
    const req = new NextRequest('http://localhost/', {
      method: 'POST',
      headers: { 'idempotency-key': 'valid-key-12345678' },
      body: JSON.stringify({ paymentId: 'p1' })
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });
});
