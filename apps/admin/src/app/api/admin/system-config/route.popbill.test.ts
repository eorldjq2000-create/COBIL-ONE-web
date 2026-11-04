import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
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

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: mockDocGet, set: mockDocSet })),
    })),
  },
}));

const normalAdminSession = {
  uid: 'admin_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
};

const superAdminSession = {
  ...normalAdminSession,
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  superAdmin: true,
};

describe('system-config popbill rejection tests', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ dummy: 'val' }),
    });
    mockDocSet.mockResolvedValue(undefined);
  });

  const testCases = [
    { name: 'popbill_id in payload', body: { docId: 'global_apis', popbill_id: 'test' } },
    { name: 'popbill_mode in body.data', body: { docId: 'global_apis', data: { popbill_mode: 'test' } } },
    { name: 'popbill_auth_key_enc in payload', body: { docId: 'global_apis', popbill_auth_key_enc: 'v1.enc' } },
    { name: 'popbill_webhook_token_hash in payload', body: { docId: 'global_apis', popbill_webhook_token_hash: 'hash' } },
    { name: 'uppercase POPBILL_ID', body: { docId: 'global_apis', POPBILL_ID: 'test' } },
    { name: 'leading whitespace popbill_id', body: { docId: 'global_apis', '  popbill_id': 'test' } },
    { name: 'popbill_webhook_enabled in payload', body: { docId: 'global_apis', popbill_webhook_enabled: true } },
    { name: 'clearFields with popbill_auth_key', body: { docId: 'global_apis', clearFields: ['popbill_auth_key'] } },
  ];

  for (const session of [normalAdminSession, superAdminSession]) {
    const roleLabel = session.superAdmin ? 'superAdmin' : 'normalAdmin';

    for (const tc of testCases) {
      it(`[${roleLabel}] rejects ${tc.name} with 400 USE_POPBILL_ENDPOINT and 0 writes`, async () => {
        vi.mocked(verifyAdmin).mockResolvedValue(session);
        const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tc.body),
        });

        const res = await POST(req);
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toContain('USE_POPBILL_ENDPOINT');
        expect(mockDocSet).toHaveBeenCalledTimes(0);
      });
    }
  }

  it('allows non-popbill keys like popbill (no underscore) and weather_enabled', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        popbill: 'allowed_field',
        weather_enabled: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledTimes(1);
  });

  it('preserves 403 for codef_* with normal admin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        codef_client_id: 'test_client',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });
});
