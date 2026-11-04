import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status }),
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/subscriptionInvoice/service', () => ({
  retrySubscriptionInvoice: vi.fn().mockResolvedValue({
    ok: true,
    invoice_id: 'sub_123',
    status: 'ISSUED',
  }),
}));

import { verifyAdmin } from '@/lib/auth/verifyAdmin';

describe('Retry Subscription Invoice Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FAILED'));
    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices/sub_123/retry', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'sub_123' }) });
    expect(res.status).toBe(401);
  });

  it('인증 성공 시 retry 호출 및 200 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices/sub_123/retry', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'sub_123' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.status).toBe('ISSUED');
  });
});
