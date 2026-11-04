import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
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
  uid: 'admin_normal',
  email: 'normal@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token_norm',
};

const superAdminSession = {
  uid: 'admin_super',
  email: 'super@cobil.kr',
  role: 'admin',
  superAdmin: true,
  sessionToken: 'token_super',
};

describe('Admin System Config Integration Limits API (C-ADM1)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
  });

  it('1: should return 403 and perform 0 writes when non-superAdmin attempts to update limits', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'global_apis',
        public_api_max_keys: 5,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
  });

  it('2: should return 400 and perform 0 writes for invalid limits (0, -1, 1.5, "300", max+1)', async () => {
    const invalidCases: Array<{ payload: Record<string, any>; key: string }> = [
      { payload: { public_api_max_keys: 0 }, key: 'public_api_max_keys' },
      { payload: { public_api_daily_requests: -1 }, key: 'public_api_daily_requests' },
      { payload: { public_api_daily_reads: 1.5 }, key: 'public_api_daily_reads' },
      { payload: { public_api_per_minute: '300' }, key: 'public_api_per_minute' },
      { payload: { public_api_max_key_days: 731 }, key: 'public_api_max_key_days' },
      { payload: { webhook_max_endpoints: 11 }, key: 'webhook_max_endpoints' },
    ];

    for (const testCase of invalidCases) {
      mockDocSet.mockClear();
      const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({
          docId: 'global_apis',
          ...testCase.payload,
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mockDocSet).not.toHaveBeenCalled();
      const data = await res.json();
      expect(data.error).toContain('INVALID_INTEGRATION_LIMIT');
      expect(data.error).toContain(testCase.key);
    }
  });

  it('3: should save boundary limit values successfully (min & max)', async () => {
    const minPayload = {
      docId: 'global_apis',
      public_api_max_keys: 1,
      public_api_daily_requests: 50,
      public_api_daily_reads: 500,
      public_api_per_minute: 10,
      public_api_max_key_days: 30,
      webhook_max_endpoints: 1,
    };
    const minReq = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify(minPayload),
    });
    const minRes = await POST(minReq);
    expect(minRes.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        public_api_max_keys: 1,
        public_api_daily_requests: 50,
        public_api_daily_reads: 500,
        public_api_per_minute: 10,
        public_api_max_key_days: 30,
        webhook_max_endpoints: 1,
      }),
      { merge: true }
    );

    mockDocSet.mockClear();

    const maxPayload = {
      docId: 'global_apis',
      public_api_max_keys: 10,
      public_api_daily_requests: 100000,
      public_api_daily_reads: 1000000,
      public_api_per_minute: 600,
      public_api_max_key_days: 730,
      webhook_max_endpoints: 10,
    };
    const maxReq = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify(maxPayload),
    });
    const maxRes = await POST(maxReq);
    expect(maxRes.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        public_api_max_keys: 10,
        public_api_daily_requests: 100000,
        public_api_daily_reads: 1000000,
        public_api_per_minute: 600,
        public_api_max_key_days: 730,
        webhook_max_endpoints: 10,
      }),
      { merge: true }
    );
  });

  it('4: should return integration limit keys as plain numbers without masking on GET', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        public_api_max_keys: 2,
        public_api_daily_requests: 300,
        public_api_daily_reads: 3000,
        public_api_per_minute: 60,
        public_api_max_key_days: 365,
        webhook_max_endpoints: 3,
      }),
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.public_api_max_keys).toBe(2);
    expect(body.public_api_daily_requests).toBe(300);
    expect(body.public_api_daily_reads).toBe(3000);
    expect(body.public_api_per_minute).toBe(60);
    expect(body.public_api_max_key_days).toBe(365);
    expect(body.webhook_max_endpoints).toBe(3);

    for (const key of [
      'public_api_max_keys',
      'public_api_daily_requests',
      'public_api_daily_reads',
      'public_api_per_minute',
      'public_api_max_key_days',
      'webhook_max_endpoints',
    ]) {
      expect(typeof body[key]).toBe('number');
      expect(body[key]).not.toHaveProperty('__masked');
    }
  });
});
