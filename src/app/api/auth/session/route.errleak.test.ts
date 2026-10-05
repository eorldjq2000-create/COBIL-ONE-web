import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  createSessionCookie: vi.fn(),
  checkRateLimit: vi.fn(),
}));

vi.mock('@/services/auth.service', () => ({
  authService: {
    createSessionCookie: mocks.createSessionCookie,
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  isDummyAdmin: false,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

import { POST } from './route';

function createFakeJwt(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

describe('POST /api/auth/session - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true, count: 1 });
  });

  it('masks internal token error details in 401 response and preserves INVALID_TOKEN code', async () => {
    mocks.createSessionCookie.mockRejectedValue(
      new Error('auth/id-token-expired: secret-internal-detail')
    );

    const token = createFakeJwt({ email: 'leak-test@example.com', sub: 'user-leak-123' });
    const req = new NextRequest('http://localhost:3000/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ idToken: token }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);

    const rawText = await res.text();
    expect(rawText).not.toContain('secret-internal-detail');

    const data = JSON.parse(rawText);
    expect(data.code).toBe('INVALID_TOKEN');
    expect(data.details).toBeUndefined();
    expect('details' in data).toBe(false);
  });

  it('masks internal server error in 500 response and does not leak details key or internal error message', async () => {
    mocks.createSessionCookie.mockRejectedValue(
      new Error('auth/id-token-expired: token error')
    );
    mocks.checkRateLimit.mockRejectedValue(
      new Error('DATABASE_CONNECTION_CRASH: redis://internal-prod:6379/critical-secret')
    );

    const token = createFakeJwt({ email: 'crash-test@example.com', sub: 'user-crash-123' });
    const req = new NextRequest('http://localhost:3000/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ idToken: token }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('DATABASE_CONNECTION_CRASH');
    expect(rawText).not.toContain('critical-secret');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('INTERNAL_SERVER_ERROR');
    expect(data.details).toBeUndefined();
    expect('details' in data).toBe(false);
  });
});
