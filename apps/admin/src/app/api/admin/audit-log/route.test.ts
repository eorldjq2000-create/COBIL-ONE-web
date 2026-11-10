import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { OperatorError } from '@/server/operatorAuth';

const mockClient = {
  query: vi.fn(async (sql: string, params?: any[]) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (typeof sql === 'string' && sql.includes('app.operator_audit_search')) {
      return {
        rows: [
          {
            id: 'd9b1a5a0-0000-0000-0000-000000000001',
            operator_id: '75a59539-49b3-4cb1-a541-bc2920c2369d',
            operator_name: '운영자-활성',
            company_id: null,
            action: 'DEMOTE_ADMIN',
            succeeded: true,
            target_type: 'user',
            target_id: 'u1',
            details: 'demote test',
            created_at: '2026-11-10T00:00:00.000Z',
          },
        ],
      };
    }
    if (typeof sql === 'string' && sql.includes('app.record_operator_audit_target')) {
      return { rows: [{ recorded: true }] };
    }
    return { rows: [] };
  }),
  release: vi.fn(),
};

const mockPool = {
  connect: vi.fn(async () => mockClient),
};

vi.mock('@/server/operatorAuth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/operatorAuth')>();
  return {
    ...actual,
    getAdminPool: () => mockPool,
  };
});

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: any, status: number) => {
    const errorMsg = typeof msg === 'string' ? msg : msg?.message || 'ERROR';
    const finalStatus = msg?.status || status || 500;
    return new Response(JSON.stringify({ error: errorMsg }), {
      status: finalStatus,
      headers: { 'Content-Type': 'application/json' },
    });
  },
}));

describe('Admin Audit Log API Route (/api/admin/audit-log)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 403 when user is not authorized operator', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(403, 'AUTH_FORBIDDEN'));
      const req = new NextRequest('http://localhost:3000/api/admin/audit-log');
      const res = await GET(req);
      expect(res.status).toBe(403);
    });

    it('returns rows and logs AUDIT_LOG_READ in same transaction', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'a17b793f-13f3-42af-9cbb-169dcbd9757d',
        operatorId: '75a59539-49b3-4cb1-a541-bc2920c2369d',
        email: 'operator@cobil.kr',
        role: 'ADMIN',
        sessionToken: 'valid_token',
      });

      const req = new NextRequest('http://localhost:3000/api/admin/audit-log?limit=10');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.rows.length).toBe(1);
      expect(data.rows[0].action).toBe('DEMOTE_ADMIN');

      const recordCalls = mockClient.query.mock.calls.filter(
        ([sql]) => typeof sql === 'string' && sql.includes('app.record_operator_audit_target'),
      );
      expect(recordCalls.length).toBe(1);
      expect((recordCalls[0] as any)[1][2]).toBe('AUDIT_LOG_READ');
      expect((recordCalls[0] as any)[1][4]).toBe('operator_audit');
    });
  });

  describe('POST', () => {
    it('returns 401 when verifyAdmin fails with missing auth', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(401, 'AUTH_MISSING'));
      const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
        method: 'POST',
        body: JSON.stringify({ actionType: 'DEMOTE_ADMIN' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
    });

    it('returns 400 when action format is invalid', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'a17b793f-13f3-42af-9cbb-169dcbd9757d',
        operatorId: '75a59539-49b3-4cb1-a541-bc2920c2369d',
        email: 'operator@cobil.kr',
        role: 'ADMIN',
        sessionToken: 'valid_token',
      });

      const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
        method: 'POST',
        body: JSON.stringify({ actionType: '123_invalid_action!' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    });

    it('records operator audit with valid action format', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'a17b793f-13f3-42af-9cbb-169dcbd9757d',
        operatorId: '75a59539-49b3-4cb1-a541-bc2920c2369d',
        email: 'operator@cobil.kr',
        role: 'ADMIN',
        sessionToken: 'valid_token',
      });

      const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
        method: 'POST',
        body: JSON.stringify({
          actionType: 'REFUND_PAYMENT',
          targetId: 'pay_999',
          details: 'refund confirmed',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);

      const recordCalls = mockClient.query.mock.calls.filter(
        ([sql]) => typeof sql === 'string' && sql.includes('app.record_operator_audit_target'),
      );
      expect(recordCalls.length).toBe(1);
      expect((recordCalls[0] as any)[1][2]).toBe('REFUND_PAYMENT');
      expect((recordCalls[0] as any)[1][5]).toBe('pay_999');
    });
  });
});
