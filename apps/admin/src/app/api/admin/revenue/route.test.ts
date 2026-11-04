import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { POST as recalculatePost } from './recalculate/route';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

const mockHistory = [
  {
    month: '202611',
    mrr: 1200000,
    arr: 14400000,
    net_new_mrr: 150000,
    churn_rate: 2.5,
    trial_conversion_rate: 40.0,
    refund_amount: 50000,
    refund_count: 1,
    net_revenue: 1150000,
    gross_revenue: 1200000,
    active_companies_count: 15,
    module_breakdown: { core: { revenue: 500000, mrr: 500000, active_count: 15 } },
    is_finalized: false,
  },
];

vi.mock('@/lib/revenue/snapshot', () => ({
  getRecentMonthlySnapshots: vi.fn(() => Promise.resolve(mockHistory)),
  getMonthlySnapshot: vi.fn(() => Promise.resolve(mockHistory[0])),
  computeMonthlySnapshotFromDb: vi.fn(() => Promise.resolve(mockHistory[0])),
  saveMonthlySnapshot: vi.fn(() => Promise.resolve(true)),
}));

import { verifyAdmin } from '@/lib/auth/verifyAdmin';

describe('Admin Revenue APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/admin/revenue', () => {
    it('1. 관리자 인증 성공 시 KPI 및 12개월 히스토리 반환', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'admin_1',
        email: 'admin@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
      });

      const req = new NextRequest('http://localhost/api/admin/revenue');
      const res = await GET(req);
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.kpi.mrr).toBe(1200000);
      expect(data.kpi.arr).toBe(14400000);
      expect(data.history).toHaveLength(1);
    });

    it('2. 인증 실패 시 500 에러 처리', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FAILED'));
      const req = new NextRequest('http://localhost/api/admin/revenue');
      const res = await GET(req);
      expect(res.status).toBe(500);
    });
  });

  describe('POST /api/admin/revenue/recalculate', () => {
    it('1. 일반 관리자는 403 거부', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'normal_admin',
        email: 'norm@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
        superAdmin: false,
      });

      const req = new NextRequest('http://localhost/api/admin/revenue/recalculate', {
        method: 'POST',
        body: JSON.stringify({ reason: '정기 감사 재계산' }),
      });
      const res = await recalculatePost(req);
      expect(res.status).toBe(403);
    });

    it('2. 사유(reason) 5자 미만 시 400 반환', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'super_admin',
        email: 'super@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
        superAdmin: true,
      });

      const req = new NextRequest('http://localhost/api/admin/revenue/recalculate', {
        method: 'POST',
        body: JSON.stringify({ reason: '짧음' }),
      });
      const res = await recalculatePost(req);
      expect(res.status).toBe(400);
    });

    it('3. 슈퍼관리자 + 유효 사유 입력 시 성공 및 감사로그 기록', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'super_admin',
        email: 'super@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
        superAdmin: true,
      });

      const req = new NextRequest('http://localhost/api/admin/revenue/recalculate', {
        method: 'POST',
        body: JSON.stringify({ reason: '11월 마감 조정으로 인한 재계산', month: '202611' }),
      });
      const res = await recalculatePost(req);
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.snapshot.mrr).toBe(1200000);
    });
  });
});
