import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createHash } from 'crypto';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ set: mockDocSet })),
    })),
  },
}));

function makeSuperAdminSession(overrides?: Record<string, unknown>) {
  return {
    uid: 'super_123',
    email: 'super@cobil.kr',
    role: 'admin',
    superAdmin: true,
    sessionToken: 'token123',
    authTime: Math.floor(Date.now() / 1000) - 10,
    mfa: { outcome: 'ok' as const },
    ...overrides,
  };
}

describe('POST /api/admin/popbill/webhook-token/rotate', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue(undefined);
  });

  it('rotates webhook token successfully for fresh superAdmin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession());
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(typeof data.token).toBe('string');
    expect(data.token).toHaveLength(64);
    expect(/^[0-9a-f]{64}$/.test(data.token)).toBe(true);
    expect(data.webhook_path).toBe('/api/finance/tax-invoices/webhook/' + data.token);

    // Verify set called 1 time without tx, and only contains the 64-char sha256 hash
    expect(mockDocSet).toHaveBeenCalledTimes(1);
    const setArg = mockDocSet.mock.calls[0][0];
    const expectedHash = createHash('sha256').update(data.token).digest('hex');
    expect(setArg).toEqual({ popbill_webhook_token_hash: expectedHash });
    expect(JSON.stringify(setArg)).not.toContain(data.token);

    // Audit log should not contain the token or hash
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    const auditDetails = vi.mocked(logAuditEvent).mock.calls[0][2];
    expect(JSON.stringify(auditDetails)).not.toContain(data.token);
    expect(JSON.stringify(auditDetails)).not.toContain(expectedHash);
  });

  it('generates distinct tokens on consecutive calls', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession());

    const req1 = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', { method: 'POST' });
    const res1 = await POST(req1);
    const data1 = await res1.json();

    const req2 = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', { method: 'POST' });
    const res2 = await POST(req2);
    const data2 = await res2.json();

    expect(data1.token).not.toBe(data2.token);
    expect(mockDocSet).toHaveBeenCalledTimes(2);
  });

  it('rejects normal admin with 403 and 0 writes', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession({ superAdmin: false }));
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', { method: 'POST' });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('rejects missing session with 401 and 0 writes', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Token required'));
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', { method: 'POST' });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  const stepUpMutations: Array<{ label: string; session: any }> = [
    {
      label: 'authTime 301 seconds ago',
      session: makeSuperAdminSession({ authTime: Math.floor(Date.now() / 1000) - 301 }),
    },
    {
      label: 'outcome challenge',
      session: makeSuperAdminSession({ mfa: { outcome: 'challenge' } }),
    },
    {
      label: 'outcome grace',
      session: makeSuperAdminSession({ mfa: { outcome: 'grace' } }),
    },
    {
      label: 'outcome enroll',
      session: makeSuperAdminSession({ mfa: { outcome: 'enroll' } }),
    },
    {
      label: 'outcome not_configured',
      session: makeSuperAdminSession({ mfa: { outcome: 'not_configured' } }),
    },
  ];

  for (const tc of stepUpMutations) {
    it(`rejects with 403 STEP_UP_REQUIRED and 0 writes when ${tc.label}`, async () => {
      vi.mocked(verifyAdmin).mockResolvedValue(tc.session);
      const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-token/rotate', { method: 'POST' });

      const res = await POST(req);
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toContain('STEP_UP_REQUIRED');
      expect(mockDocSet).toHaveBeenCalledTimes(0);
    });
  }
});
