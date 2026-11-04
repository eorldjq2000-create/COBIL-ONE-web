import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status }),
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/subscriptionInvoice/query', () => ({
  listSubscriptionInvoices: vi.fn().mockResolvedValue([
    { invoice_id: 'pay_1', company_code: 'COMP_A', amount: 55000, status: 'ISSUED' },
  ]),
}));

vi.mock('@/lib/subscriptionInvoice/service', () => ({
  issueSubscriptionInvoice: vi.fn().mockResolvedValue({
    ok: true,
    invoice_id: 'pay_test',
    status: 'ISSUED',
  }),
}));

import { verifyAdmin } from '@/lib/auth/verifyAdmin';

describe('Admin Subscription Invoices API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET 인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FAILED'));
    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET 인증 성공 시 인보이스 목록 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices?status=ISSUED');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.invoices).toHaveLength(1);
  });

  it('POST body 파싱 실패 시 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('POST 정상 결제 ID 전달 시 발행 처리 후 200 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices', {
      method: 'POST',
      body: JSON.stringify({ payment_id: 'pay_test' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.status).toBe('ISSUED');
  });
});
