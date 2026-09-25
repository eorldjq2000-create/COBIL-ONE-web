import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

import { POST } from './route';

describe('POST /api/auth/set-token-cookie', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user-123', status: 200 });
  });

  it('🔴 시험 3: 토큰 검증 실패 시 401 반환 및 Set-Cookie 헤더 없음', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: 'UNAUTHORIZED', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/auth/set-token-cookie', {
      method: 'POST',
      body: JSON.stringify({ token: 'invalid.jwt.token' }),
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('UNAUTHORIZED');
    // Set-Cookie 헤더가 설정되지 않아야 함
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.cookies.get('cobil_auth_token')).toBeUndefined();
  });

  it('시험 4: 토큰 검증 성공 시 200 및 쿠키 기존 속성 그대로 설정', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/set-token-cookie', {
      method: 'POST',
      body: JSON.stringify({ token: 'valid.mock.token' }),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    const cookie = res.cookies.get('cobil_auth_token');
    expect(cookie).toBeDefined();
    expect(cookie?.value).toBe('valid.mock.token');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.path).toBe('/');
    expect(cookie?.sameSite).toBe('lax');
    expect(cookie?.maxAge).toBe(3600);
  });

  it('시험 5: OTP 미확인 사용자 → 401 MFA_REQUIRED 및 쿠키 Set-Cookie 없음 (프록시 차단)', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: 'MFA_REQUIRED', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/auth/set-token-cookie', {
      method: 'POST',
      body: JSON.stringify({ token: 'mfa-pending.token' }),
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('MFA_REQUIRED');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.cookies.get('cobil_auth_token')).toBeUndefined();
  });
});
