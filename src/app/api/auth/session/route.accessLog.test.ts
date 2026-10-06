import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  createSessionCookie: vi.fn(),
  recordLoginIfFresh: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  isDummyAdmin: false,
}));

vi.mock('@/services/auth.service', () => ({
  authService: { createSessionCookie: mocks.createSessionCookie },
}));

vi.mock('@/lib/audit/accessLog', () => ({
  recordLoginIfFresh: mocks.recordLoginIfFresh,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

import { POST } from './route';

describe('POST /api/auth/session accessLog wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it('세션 생성 성공 시 recordLoginIfFresh 가 호출됨', async () => {
    mocks.createSessionCookie.mockResolvedValue({
      sessionCookie: 'mock-session-cookie',
      expiresIn: 3600000,
    });

    const req = new NextRequest('http://localhost:3000/api/auth/session', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ idToken: 'valid-test-token' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.recordLoginIfFresh).toHaveBeenCalledTimes(1);
    expect(mocks.recordLoginIfFresh).toHaveBeenCalledWith('valid-test-token', req);
  });

  it('세션 쿠키 발급 실패 시 recordLoginIfFresh 가 호출되지 않음', async () => {
    mocks.createSessionCookie.mockRejectedValue(new Error('Invalid token'));

    const req = new NextRequest('http://localhost:3000/api/auth/session', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ idToken: 'invalid-token' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.recordLoginIfFresh).not.toHaveBeenCalled();
  });
});
