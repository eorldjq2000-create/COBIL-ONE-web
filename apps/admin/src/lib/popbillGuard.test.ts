import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authorizePopbill, requireStepUp } from './popbillGuard';
import { verifyAdmin, createErrorResponse, AdminSession } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: vi.fn((msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }),
}));

describe('popbillGuard authorizePopbill and requireStepUp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRateLimitStore();
  });

  it('maps AUTH_* errors to correct HTTP status codes', async () => {
    const req = new Request('http://localhost/api/test');

    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FORBIDDEN: Access denied'));
    const r1 = await authorizePopbill(req, { superAdmin: false });
    expect('res' in r1 && r1.res.status).toBe(403);

    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_SESSION_MISSING: No token'));
    const r2 = await authorizePopbill(req, { superAdmin: false });
    expect('res' in r2 && r2.res.status).toBe(401);

    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('ADMIN_MFA_NOT_CONFIGURED: Set MFA'));
    const r3 = await authorizePopbill(req, { superAdmin: false });
    expect('res' in r3 && r3.res.status).toBe(503);
  });

  it('masks non-AUTH errors to fixed AUTH_VALIDATION_FAILED and 401 status', async () => {
    const req = new Request('http://localhost/api/test');
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('Sensitive DB connection string leaked'));
    const res = await authorizePopbill(req, { superAdmin: false });
    expect('res' in res).toBe(true);
    if ('res' in res) {
      expect(res.res.status).toBe(401);
      const data = await res.res.json();
      expect(data.error).toBe('AUTH_VALIDATION_FAILED');
      expect(data.error).not.toContain('Sensitive DB');
    }
  });

  it('rejects non-superAdmin when superAdmin is required', async () => {
    const req = new Request('http://localhost/api/test');
    const normalAdmin: AdminSession = {
      uid: 'user1',
      email: 'user1@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    };
    vi.mocked(verifyAdmin).mockResolvedValueOnce(normalAdmin);

    const res = await authorizePopbill(req, { superAdmin: true });
    expect('res' in res).toBe(true);
    if ('res' in res) {
      expect(res.res.status).toBe(403);
      const data = await res.res.json();
      expect(data.error).toContain('AUTH_FORBIDDEN: Super admin privileges required');
    }
  });

  it('enforces rate limit: 20 calls allowed, 21st call returns 429', async () => {
    const req = new Request('http://localhost/api/test');
    const superAdmin: AdminSession = {
      uid: 'user_super',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    };

    for (let i = 0; i < 20; i++) {
      vi.mocked(verifyAdmin).mockResolvedValueOnce(superAdmin);
      const res = await authorizePopbill(req, { superAdmin: true, rateKey: 'test_limit' });
      expect('session' in res).toBe(true);
    }

    vi.mocked(verifyAdmin).mockResolvedValueOnce(superAdmin);
    const res21 = await authorizePopbill(req, { superAdmin: true, rateKey: 'test_limit' });
    expect('res' in res21).toBe(true);
    if ('res' in res21) {
      expect(res21.res.status).toBe(429);
      const data = await res21.res.json();
      expect(data.error).toContain('RATE_LIMIT_EXCEEDED');
    }
  });

  it('requireStepUp returns null for fresh sessions and 403 response for stale sessions', async () => {
    const nowMs = 1700000000000;
    const nowSec = Math.floor(nowMs / 1000);

    const freshSession: Pick<AdminSession, 'authTime' | 'mfa'> = {
      authTime: nowSec - 100,
      mfa: { outcome: 'ok' },
    };
    expect(requireStepUp(freshSession, nowMs)).toBeNull();

    const staleSession: Pick<AdminSession, 'authTime' | 'mfa'> = {
      authTime: nowSec - 301,
      mfa: { outcome: 'ok' },
    };
    const staleRes = requireStepUp(staleSession, nowMs);
    expect(staleRes).not.toBeNull();
    expect(staleRes!.status).toBe(403);
    const data = await staleRes!.json();
    expect(data.error).toContain('STEP_UP_REQUIRED');
  });
});
