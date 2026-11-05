import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifySessionCookie: vi.fn(),
  revokeUserSessions: vi.fn(),
}));

vi.mock('@/services/auth.service', () => ({
  authService: {
    verifySessionCookie: mocks.verifySessionCookie,
    revokeUserSessions: mocks.revokeUserSessions,
  },
}));

vi.mock('@/lib/security/originGuard', () => ({
  isAllowedOrigin: vi.fn(() => true),
}));

import { POST } from './route';

describe('POST /api/auth/logout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('일반 고객 세션 로그아웃 시 revokeUserSessions를 호출한다', async () => {
    mocks.verifySessionCookie.mockResolvedValue({
      uid: 'customer_123',
      email: 'cust@cobil.kr',
    });

    const req = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    });
    req.cookies.set('session', 'valid-customer-session-cookie');

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.revokeUserSessions).toHaveBeenCalledWith('customer_123');
  });

  it('대리접속(imp: true) 세션 로그아웃 시 고객 세션을 폐기하지 않는다 (revokeUserSessions 호출 안 함)', async () => {
    mocks.verifySessionCookie.mockResolvedValue({
      uid: 'imp_sess_99',
      target_uid: 'customer_123',
      imp: true,
    });

    const req = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    });
    req.cookies.set('session', 'valid-imp-session-cookie');

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.revokeUserSessions).not.toHaveBeenCalled();
  });
});
