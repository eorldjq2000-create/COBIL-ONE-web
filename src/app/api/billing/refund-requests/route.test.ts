import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST, GET } from './route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/billing/billingOwner', () => ({ isBillingOwner: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/services/billing/subscriptionRefundRequest', () => ({
  createSubscriptionRefundRequest: vi.fn(),
  listSubscriptionRefundRequests: vi.fn()
}));

import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { checkRateLimit } from '@/lib/rateLimit';
import { createSubscriptionRefundRequest, listSubscriptionRefundRequests } from '@/services/billing/subscriptionRefundRequest';

describe('refund-requests route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true, limit: 10, remaining: 9, reset: Date.now() + 3600000 });
  });

  it('POST returns 429 when rate limit is exceeded', async () => {
    vi.mocked(verifyUser).mockResolvedValue({ uid: 'u1', userData: { role: 'master' } } as any);
    vi.mocked(isBillingOwner).mockReturnValue(true);
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: false, limit: 10, remaining: 0, reset: Date.now() + 3600000 });

    const req = new NextRequest('http://localhost/', {
      method: 'POST',
      headers: { 'idempotency-key': 'valid-key-12345678' },
      body: JSON.stringify({ paymentId: 'p1' })
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe('RATE_LIMIT_EXCEEDED');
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
