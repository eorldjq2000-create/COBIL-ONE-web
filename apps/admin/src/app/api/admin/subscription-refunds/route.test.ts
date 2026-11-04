import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from './route';
import { NextRequest } from 'next/server';
import * as auth from '@/lib/auth/verifyAdmin';
import * as ref from '@/lib/billing/subscriptionRefund';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn()
}));

vi.mock('@/lib/billing/subscriptionRefund', () => ({
  listSubscriptionRefundRequests: vi.fn(),
  approveSubscriptionRefund: vi.fn(),
  rejectSubscriptionRefund: vi.fn()
}));

describe('/api/admin/subscription-refunds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET: 401 if no session', async () => {
    (auth.verifyAdmin as any).mockResolvedValue(null);
    const req = new NextRequest('http://localhost');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET: 403 if not master', async () => {
    (auth.verifyAdmin as any).mockResolvedValue({ role: 'admin' });
    const req = new NextRequest('http://localhost');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('GET: 200 with data for master', async () => {
    (auth.verifyAdmin as any).mockResolvedValue({ role: 'master' });
    (ref.listSubscriptionRefundRequests as any).mockResolvedValue([{ id: 'req1' }]);
    const req = new NextRequest('http://localhost');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.data[0].id).toBe('req1');
  });

  it('POST: 400 for invalid action', async () => {
    (auth.verifyAdmin as any).mockResolvedValue({ role: 'master' });
    const req = new NextRequest('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'r1', action: 'unknown' })
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('POST: 401 if no session', async () => {
    (auth.verifyAdmin as any).mockResolvedValue(null);
    const req = new NextRequest('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'r1', action: 'approve' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(ref.approveSubscriptionRefund).toHaveBeenCalledTimes(0);
  });

  it('POST: 403 if not master (writes 0, PG calls 0)', async () => {
    (auth.verifyAdmin as any).mockResolvedValue({ role: 'admin' });
    const req = new NextRequest('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'r1', action: 'approve' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(ref.approveSubscriptionRefund).toHaveBeenCalledTimes(0);
    expect(ref.rejectSubscriptionRefund).toHaveBeenCalledTimes(0);
  });

  it('POST: 200 on approve', async () => {
    (auth.verifyAdmin as any).mockResolvedValue({ role: 'master' });
    (ref.approveSubscriptionRefund as any).mockResolvedValue({ status: 200, success: true });
    const req = new NextRequest('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'r1', action: 'approve' })
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(ref.approveSubscriptionRefund).toHaveBeenCalledTimes(1);
  });
});
