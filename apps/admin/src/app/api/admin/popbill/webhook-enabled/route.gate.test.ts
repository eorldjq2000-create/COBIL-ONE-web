import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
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

function makeFreshSuperAdmin() {
  return {
    uid: 'super_123',
    email: 'super@cobil.kr',
    role: 'admin',
    superAdmin: true,
    sessionToken: 'token123',
    authTime: Math.floor(Date.now() / 1000) - 10,
    mfa: { outcome: 'ok' as const },
  };
}

describe('POST /api/admin/popbill/webhook-enabled (gate SIGNATURE / IP)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue(undefined);
  });

  it('allows enable when WEBHOOK_GATE_RESULT is SIGNATURE', async () => {
    vi.resetModules();
    const actualConfig = await vi.importActual<typeof import('@/lib/popbillConfig')>('@/lib/popbillConfig');
    vi.doMock('@/lib/popbillConfig', () => ({
      ...actualConfig,
      WEBHOOK_GATE_RESULT: 'SIGNATURE',
    }));

    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue(makeFreshSuperAdmin());

    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enable' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ success: true, webhook_enabled: true });

    expect(mockDocSet).toHaveBeenCalledTimes(1);
    expect(mockDocSet).toHaveBeenCalledWith({ popbill_webhook_enabled: true }, { merge: true });
  });

  it('allows enable when WEBHOOK_GATE_RESULT is IP', async () => {
    vi.resetModules();
    const actualConfig = await vi.importActual<typeof import('@/lib/popbillConfig')>('@/lib/popbillConfig');
    vi.doMock('@/lib/popbillConfig', () => ({
      ...actualConfig,
      WEBHOOK_GATE_RESULT: 'IP',
    }));

    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue(makeFreshSuperAdmin());

    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost:3000/api/admin/popbill/webhook-enabled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enable' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ success: true, webhook_enabled: true });

    expect(mockDocSet).toHaveBeenCalledTimes(1);
    expect(mockDocSet).toHaveBeenCalledWith({ popbill_webhook_enabled: true }, { merge: true });
  });
});
