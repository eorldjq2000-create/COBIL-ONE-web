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
  issueRefundAmendmentInvoice: vi.fn().mockResolvedValue({
    ok: true,
    invoice_id: 'pay_123_refund',
    status: 'ISSUED',
  }),
}));

import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { issueRefundAmendmentInvoice } from '@/lib/subscriptionInvoice/service';

describe('Refund Subscription Invoice Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FAILED'));
    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices/pay_123/refund', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'pay_123' }) });
    expect(res.status).toBe(401);
  });

  it('정상 요청 시 환불 수정발행 성공 및 200 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    vi.mocked(issueRefundAmendmentInvoice).mockResolvedValueOnce({
      ok: true,
      invoice_id: 'pay_123_refund',
      status: 'ISSUED',
    });

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices/pay_123/refund', {
      method: 'POST',
      body: JSON.stringify({ refund_amount: 55000, reason: '고객 환불 요청' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'pay_123' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.invoice_id).toBe('pay_123_refund');
  });

  it('환불 금액 초과 시 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      superAdmin: true,
      authTime: Date.now(),
      mfa: { outcome: 'verified' },
    } as any);

    vi.mocked(issueRefundAmendmentInvoice).mockResolvedValueOnce({
      ok: false,
      invoice_id: 'pay_123_refund',
      status: 'FAILED',
      code: 'INVALID_REFUND_AMOUNT',
      message: '환불 금액은 원 결제 금액을 초과할 수 없습니다.',
    });

    const req = new NextRequest('https://admin.cobil.kr/api/admin/subscription-invoices/pay_123/refund', {
      method: 'POST',
      body: JSON.stringify({ refund_amount: 999999 }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'pay_123' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('INVALID_REFUND_AMOUNT');
  });
});
