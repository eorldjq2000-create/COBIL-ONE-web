import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/external-apis/nts', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/external-apis/nts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NTS_API_KEY = 'dummy-service-key';
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_A' },
      status: 200,
    });
    mocks.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 60,
      remaining: 59,
      reset: 3600,
    });
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        status_code: 'OK',
        data: [{ b_no: '1234567890', b_stt: '계속사업자' }],
      }),
    });
  });

  it('a: rejects unauthorized caller with 401 and 0 external API calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const res = await POST(makeReq({ action: 'status', b_no: ['1234567890'] }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('b: rejects rate limit exceeded with 429 and 0 external API calls', async () => {
    mocks.checkRateLimit.mockResolvedValue({
      success: false,
      limit: 60,
      remaining: 0,
      reset: 3600,
    });

    const res = await POST(makeReq({ action: 'status', b_no: ['1234567890'] }));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('요청이 너무 많습니다');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('c: returns normal response schema when authenticated and within rate limit', async () => {
    const res = await POST(makeReq({ action: 'status', b_no: ['1234567890'] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status_code).toBe('OK');
    expect(body.data).toBeDefined();
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('d: verifies rate limit key contains caller uid', async () => {
    await POST(makeReq({ action: 'status', b_no: ['1234567890'] }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('extapi_nts_user-1', 60, 3600);
  });
});
