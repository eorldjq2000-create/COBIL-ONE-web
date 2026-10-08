import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkRateLimit: vi.fn(),
  isAllowedOrigin: vi.fn(),
  resendFailedBatch: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('@/lib/webhooks/webhookResend', () => ({
  resendFailedBatch: mocks.resendFailedBatch,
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
  return new NextRequest(`http://localhost:3000/api/settings/webhooks/${id}/resend-failed`, {
    method: 'POST',
    headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('POST /api/settings/webhooks/[id]/resend-failed', () => {
  const epId = `ep${Buffer.alloc(6, 0x33).toString('hex')}`;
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
    mocks.resendFailedBatch.mockResolvedValueOnce({ ok: false, status: 503, error: 'WEBHOOKS_DISABLED' });
    const res503 = await POST(createReq(epId), { params: { id: epId } });
    expect(res503.status).toBe(503);

    mocks.resendFailedBatch.mockResolvedValueOnce({ ok: false, status: 404, error: 'NOT_FOUND' });
    const res404 = await POST(createReq(epId), { params: { id: epId } });
    expect(res404.status).toBe(404);

    mocks.resendFailedBatch.mockResolvedValueOnce({ ok: false, status: 409, error: 'ENDPOINT_DISABLED' });
    const res409 = await POST(createReq(epId), { params: { id: epId } });
    expect(res409.status).toBe(409);
    expect(mockDb.writeCount).toBe(0);
  });

  it('returns batch resend stats on success: 200 with sent, delivered, failed, skipped', async () => {
    mocks.resendFailedBatch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      sent: 5,
      delivered: 4,
      failed: 1,
      skipped: 15,
    });
    const res = await POST(createReq(epId), { params: { id: epId } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ sent: 5, delivered: 4, failed: 1, skipped: 15 });
  });
});
