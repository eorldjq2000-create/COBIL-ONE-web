import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
}));

const mockAdminLogsAdd = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'AdminLogs') {
        return {
          add: mockAdminLogsAdd,
        };
      }
      return {};
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP'),
  },
}));

describe('Admin Audit Log API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return 401 when verifyAdmin fails with missing auth', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required'));

    const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'DEMOTE_ADMIN',
        targetId: 'user_1',
        details: 'test',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockAdminLogsAdd).not.toHaveBeenCalled();
  });

  it('should return 403 when user is not authorized as admin', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: User does not possess ADMIN privileges'));

    const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'DEMOTE_ADMIN',
        targetId: 'user_1',
        details: 'test',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockAdminLogsAdd).not.toHaveBeenCalled();
  });

  it('should return 400 when actionType is missing', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_session_uid',
      email: 'admin@cobil.kr',
      role: 'ADMIN',
      sessionToken: 'valid_token',
    });

    const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
      method: 'POST',
      body: JSON.stringify({
        targetId: 'user_1',
        details: 'missing actionType',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockAdminLogsAdd).not.toHaveBeenCalled();
  });

  it('should write to AdminLogs using verified admin session and ignore spoofed admin_uid/email in body', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'real_admin_uid',
      email: 'real_admin@cobil.kr',
      role: 'ADMIN',
      sessionToken: 'valid_token',
    });
    mockAdminLogsAdd.mockResolvedValue({ id: 'log_doc_123' });

    const req = new NextRequest('http://localhost:3000/api/admin/audit-log', {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'REFUND_PAYMENT',
        targetId: 'pay_999',
        details: 'refund confirmed',
        admin_uid: 'spoofed_uid',
        admin_email: 'spoofed@cobil.kr',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.id).toBe('log_doc_123');

    expect(mockAdminLogsAdd).toHaveBeenCalledTimes(1);
    expect(mockAdminLogsAdd).toHaveBeenCalledWith({
      admin_uid: 'real_admin_uid',
      admin_email: 'real_admin@cobil.kr',
      action_type: 'REFUND_PAYMENT',
      target_id: 'pay_999',
      details: 'refund confirmed',
      created_at: 'MOCK_SERVER_TIMESTAMP',
    });
  });
});
