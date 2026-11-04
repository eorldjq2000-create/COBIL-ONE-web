import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET, POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import {
  listTokenRefundRequests,
  approveTokenRefund,
  rejectTokenRefund,
} from '@/lib/tokens/tokenRefund';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/tokens/tokenRefund', () => ({
  listTokenRefundRequests: vi.fn(),
  approveTokenRefund: vi.fn(),
  rejectTokenRefund: vi.fn(),
}));

describe('Admin Token Refunds API (/api/admin/token-refunds)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  describe('GET /api/admin/token-refunds', () => {
    const createReq = () => new Request('http://localhost:3000/api/admin/token-refunds');

    it('1. 비인증/정지 관리자 접근 시 401/403 거부 및 목록 조회 0회', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
      const res = await GET(createReq());
      expect(res.status).toBe(403);
      expect(listTokenRefundRequests).not.toHaveBeenCalled();
    });

    it('2. 정상 관리자 조회 시 환불 요청 목록 200 반환', async () => {
      vi.mocked(listTokenRefundRequests).mockResolvedValue([
        {
          id: 'req_001',
          company_code: 'COMP_01',
          lot_id: 'lot_01',
          payment_id: 'pay_01',
          paid_won: 100000,
          granted: 100,
          tokens: 100,
          rule: 'FULL_7D',
          quote_won: 100000,
          status: 'REQUESTED',
          requested_by: 'user_1',
          requested_at: '2026-10-01',
          idempotency_key: 'idem_1',
        },
      ]);

      const res = await GET(createReq());
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.requests).toHaveLength(1);
      expect(body.requests[0].id).toBe('req_001');
    });
  });

  describe('POST /api/admin/token-refunds', () => {
    const createReq = (body: any) =>
      new Request('http://localhost:3000/api/admin/token-refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('3. 비인증/탈퇴 관리자 접근 시 401/403 거부', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN'));
      const res = await POST(createReq({ action: 'APPROVE', request_id: 'req_001' }));
      expect(res.status).toBe(403);
      expect(approveTokenRefund).not.toHaveBeenCalled();
    });

    it('4. 필수 파라미터 누락 또는 올바르지 않은 action 요청 시 400 반환', async () => {
      const res1 = await POST(createReq({ action: 'APPROVE' })); // request_id 누락
      expect(res1.status).toBe(400);

      const res2 = await POST(createReq({ action: 'INVALID_ACTION', request_id: 'req_001' }));
      expect(res2.status).toBe(400);
      expect(approveTokenRefund).not.toHaveBeenCalled();
      expect(rejectTokenRefund).not.toHaveBeenCalled();
    });

    it('BUG: 토큰 환불 승인(APPROVE) 시 일반 관리자(superAdmin: false) 차단 검사 누락 (403 미반환)', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'normal_admin_uid',
        email: 'normal@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
        superAdmin: false, // 일반 관리자
      });

      const res = await POST(createReq({ action: 'APPROVE', request_id: 'req_001' }));
      expect(res.status).toBe(403);
      expect(approveTokenRefund).not.toHaveBeenCalled();
    });

    it('5. 최고관리자의 정상 승인(APPROVE) 처리 시 200 반환', async () => {
      vi.mocked(approveTokenRefund).mockResolvedValue({
        success: true,
        message: 'Refund approved.',
        status: 200,
        requestId: 'req_001',
      });

      const res = await POST(createReq({ action: 'APPROVE', request_id: 'req_001' }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(approveTokenRefund).toHaveBeenCalledWith(
        expect.objectContaining({ uid: 'admin_test_uid' }),
        'req_001'
      );
    });

    it('6. 정상 반려(REJECT) 처리 시 200 반환', async () => {
      vi.mocked(rejectTokenRefund).mockResolvedValue({
        success: true,
        message: 'Refund rejected.',
        status: 200,
        requestId: 'req_001',
      });

      const res = await POST(
        createReq({ action: 'REJECT', request_id: 'req_001', reason: '조건 미충족' })
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(rejectTokenRefund).toHaveBeenCalledWith(
        expect.objectContaining({ uid: 'admin_test_uid' }),
        'req_001',
        '조건 미충족'
      );
    });
  });
});
