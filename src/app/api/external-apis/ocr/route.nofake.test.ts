import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));

import { POST } from './route';

const makeReq = (body: object = {}) =>
  new NextRequest('http://localhost:3000/api/external-apis/ocr', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/external-apis/ocr (nofake contract)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated caller with 401', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
  });

  it('rejects when rate limit is exceeded with 429', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-123',
      userData: { company_code: 'COMP_A' },
      status: 200,
    });
    mocks.checkRateLimit.mockResolvedValue({
      success: false,
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('요청이 너무 많습니다');
  });

  it('returns 501 OCR_MOVED on authenticated request without fake data', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-123',
      userData: { company_code: 'COMP_A' },
      status: 200,
    });
    mocks.checkRateLimit.mockResolvedValue({
      success: true,
    });

    const res = await POST(makeReq({ sample: true }));
    expect(res.status).toBe(501);

    const body = await res.json();
    expect(body.error).toBe('OCR_MOVED');
    expect(body.message).toBe('영수증 인식은 전표 화면의 OCR 스캔을 이용해 주세요.');

    const bodyStr = JSON.stringify(body);
    expect(bodyStr).not.toContain('154000');
    expect(bodyStr).not.toContain('코빌파트너스');
    expect(bodyStr).not.toContain('Mock');
  });
});
