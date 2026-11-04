import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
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

const callerSession = {
  uid: 'admin_uid_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
};

const superAdminSession = {
  ...callerSession,
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  superAdmin: true,
};

describe('Admin System Config API Route (Part 3)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
  });

  it('19: should return 400 when codef_env is "prod" (outside sandbox|demo|production)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', codef_env: 'prod' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_CODEF_ENV');
  });

  it('20: should return 400 when limit is 0, 101, or 1.5', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    for (const invalidLimit of [0, 101, 1.5]) {
      const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({ docId: 'global_apis', codef_card_daily_sync_limit: invalidLimit }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('INVALID_CODEF_DAILY_LIMIT');
    }
  });

  it('21: should save limit 10 and return codef_env without masking on GET', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const postReq = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'global_apis',
        codef_card_daily_sync_limit: 10,
        codef_env: 'sandbox',
      }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      { codef_card_daily_sync_limit: 10, codef_env: 'sandbox' },
      { merge: true }
    );

    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        codef_env: 'sandbox',
        codef_card_daily_sync_limit: 10,
        codef_public_key: 'MOCK_PUBLIC_KEY',
      }),
    });
    const getRes = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.codef_env).toBe('sandbox');
    expect(body.codef_card_daily_sync_limit).toBe(10);
    expect(body.codef_public_key).toEqual({ __masked: true, hasValue: true });
  });

  it('22: should return 403 and perform 0 writes when normal admin attempts to save codef_env', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', codef_env: 'sandbox' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
  });

  it('23: should return 403 and perform 0 writes when normal admin attempts to clear codef fields', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', clearFields: ['codef_client_secret'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
  });

  it('24: should allow normal admin to save non-codef fields such as weather settings', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: 'NEW_WEATHER_KEY' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ weather_key: 'NEW_WEATHER_KEY' }),
      { merge: true }
    );
  });
});
