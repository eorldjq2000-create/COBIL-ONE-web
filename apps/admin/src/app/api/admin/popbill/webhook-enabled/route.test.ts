import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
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

describe('POST /api/admin/popbill/webhook-enabled (default gate NONE)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue(undefined);
  });

  it('rejects enable with 409 WEBHOOK_GATE_NOT_PASSED and 0 writes when fresh step-up but gate is NONE', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession());
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enable' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('WEBHOOK_GATE_NOT_PASSED');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('rejects enable with 403 STEP_UP_REQUIRED before checking gate when step-up is stale', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(
      makeSuperAdminSession({ authTime: Math.floor(Date.now() / 1000) - 305 })
    );
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enable' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('STEP_UP_REQUIRED');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('allows disable even with stale step-up / grace outcome and sets popbill_webhook_enabled to false', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(
      makeSuperAdminSession({
        authTime: Math.floor(Date.now() / 1000) - 400,
        mfa: { outcome: 'grace' },
      })
    );
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disable' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ success: true, webhook_enabled: false });

    expect(mockDocSet).toHaveBeenCalledTimes(1);
    expect(mockDocSet).toHaveBeenCalledWith({ popbill_webhook_enabled: false }, { merge: true });
    expect(logAuditEvent).toHaveBeenCalledWith(
      'POPBILL_WEBHOOK_ENABLED_CHANGED',
      expect.anything(),
      { action: 'disable', gate_result: 'NONE' }
    );
  });

  it('rejects normal admin for both enable and disable with 403 and 0 writes', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession({ superAdmin: false }));

    for (const action of ['enable', 'disable']) {
      const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });

      const res = await POST(req);
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toContain('AUTH_FORBIDDEN');
    }
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  const invalidBodies = [
    { name: 'missing action', body: {} },
    { name: 'toggle action', body: { action: 'toggle' } },
    { name: 'uppercase ENABLE', body: { action: 'ENABLE' } },
    { name: 'extra keys', body: { action: 'enable', extra: 123 } },
    { name: 'non-object body', body: 'enable' },
  ];

  for (const tc of invalidBodies) {
    it(`rejects invalid body (${tc.name}) with 400 and 0 writes`, async () => {
      vi.mocked(verifyAdmin).mockResolvedValue(makeSuperAdminSession());
      const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tc.body),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('INVALID_REQUEST');
      expect(mockDocSet).toHaveBeenCalledTimes(0);
    });
  }
});
