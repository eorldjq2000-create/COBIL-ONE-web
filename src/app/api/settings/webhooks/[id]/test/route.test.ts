import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkRateLimit: vi.fn(),
  isAllowedOrigin: vi.fn(),
  testWebhookEndpoint: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('@/lib/webhooks/webhookResend', () => ({
  testWebhookEndpoint: mocks.testWebhookEndpoint,
}));

import { POST } from './route';

function makeMockDb() {
  let writeCount = 0;
  return {
    collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }),
    get writeCount() { return writeCount; },
  };
}

function createReq(id: string, body?: any, origin = 'http://localhost:3000') {
  return new NextRequest(`http://localhost:3000/api/settings/webhooks/${id}/test`, {
    method: 'POST',
    headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('POST /api/settings/webhooks/[id]/test', () => {
  const epId = `ep${Buffer.alloc(6, 0x31).toString('hex')}`;
  let mockDb: ReturnType<typeof makeMockDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = makeMockDb();
    mocks.getAdminDb.mockReturnValue(mockDb);
    mocks.verifyUser.mockResolvedValue({
      error: null,
      uid: 'u1',
      userData: { role: 'master', company_code: 'c1' },
    });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it('blocks non-representative with 403 and 0 writes', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      error: null,
      userData: { role: 'staff', company_code: 'c1' },
    });
    const res = await POST(createReq(epId), { params: { id: epId } });
    expect(res.status).toBe(403);
    expect(mockDb.writeCount).toBe(0);
  });

  it('blocks disallowed origin with 403 and 0 writes', async () => {
    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    const res = await POST(createReq(epId, undefined, 'http://evil.com'), { params: { id: epId } });
    expect(res.status).toBe(403);
    expect(mockDb.writeCount).toBe(0);
  });

  it('returns 429 when rate limit exceeded with 0 writes', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });
    const res = await POST(createReq(epId), { params: { id: epId } });
    expect(res.status).toBe(429);
    expect(mockDb.writeCount).toBe(0);
  });

  it('returns 400 on invalid endpoint ID or unknown body keys with 0 writes', async () => {
    const resId = await POST(createReq('bad_id'), { params: { id: 'bad_id' } });
    expect(resId.status).toBe(400);

    const resBody = await POST(createReq(epId, { unknown: 1 }), { params: { id: epId } });
    expect(resBody.status).toBe(400);
    expect(mockDb.writeCount).toBe(0);
  });

  it('handles 503 kill switch, 404 not found, 409 disabled with 0 writes', async () => {
    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: false, status: 503, error: 'WEBHOOKS_DISABLED' });
    const res503 = await POST(createReq(epId), { params: { id: epId } });
    expect(res503.status).toBe(503);

    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: false, status: 404, error: 'NOT_FOUND' });
    const res404 = await POST(createReq(epId), { params: { id: epId } });
    expect(res404.status).toBe(404);

    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: false, status: 409, error: 'ENDPOINT_DISABLED' });
    const res409 = await POST(createReq(epId), { params: { id: epId } });
    expect(res409.status).toBe(409);
    expect(mockDb.writeCount).toBe(0);
  });

  it('returns test results: 200 success, 500 error, SSRF_BLOCKED with 0 writes', async () => {
    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: true, status: 200, status_code: 200, error: null });
    const res200 = await POST(createReq(epId), { params: { id: epId } });
    expect(res200.status).toBe(200);
    const json200 = await res200.json();
    expect(json200).toEqual({ ok: true, status_code: 200, error: null });

    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: false, status: 200, status_code: 500, error: 'HTTP_500' });
    const res500 = await POST(createReq(epId), { params: { id: epId } });
    const json500 = await res500.json();
    expect(json500).toEqual({ ok: false, status_code: 500, error: 'HTTP_500' });

    mocks.testWebhookEndpoint.mockResolvedValueOnce({ ok: false, status: 200, status_code: null, error: 'SSRF_BLOCKED' });
    const resSsrf = await POST(createReq(epId), { params: { id: epId } });
    const jsonSsrf = await resSsrf.json();
    expect(jsonSsrf).toEqual({ ok: false, status_code: null, error: 'SSRF_BLOCKED' });
    expect(mockDb.writeCount).toBe(0);
  });
});
