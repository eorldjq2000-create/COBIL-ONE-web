import { afterEach, describe, it, expect, vi } from 'vitest';
import { POST } from './route';
import { authRequest } from '../../../../lib/auth/operatorProfile';
import { OperatorError } from '../../../../server/operatorAuth';
vi.mock('../../../../lib/auth/operatorProfile', async (load) => ({ ...await load(), authRequest: vi.fn() }));
afterEach(() => vi.clearAllMocks());

describe('POST /api/auth/logout', () => {
  it('1. 로그아웃 요청 시 200 반환 및 성공 메시지 확인', async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toBe('로그아웃 되었습니다.');
  });

  it('2. 응답 쿠키에 token 만료 설정(httpOnly: true, expires: 0, path: /) 확인', async () => {
    const res = await POST();
    const tokenCookie = res.cookies.get('token');
    expect(tokenCookie).toBeDefined();
    expect(tokenCookie?.value).toBe('');
    expect(tokenCookie?.httpOnly).toBe(true);
    expect(tokenCookie?.path).toBe('/');
  });

  it('expires both operator cookies even if provider revocation fails', async () => {
    vi.mocked(authRequest).mockRejectedValue(new OperatorError(503, 'AUTH_UNAVAILABLE'));
    const response = await POST(new Request('http://localhost/api/auth/logout', {
      method: 'POST', headers: { cookie: 'cobil_operator_access=signed.payload.signature' },
    }));
    expect(response.status).toBe(503);
    for (const name of ['cobil_operator_access', 'cobil_operator_refresh', 'token']) {
      expect(response.cookies.get(name)).toMatchObject({ value: '', maxAge: 0, httpOnly: true, sameSite: 'strict', path: '/' });
    }
    expect(await response.json()).toMatchObject({ error: 'AUTH_UNAVAILABLE' });
    expect(authRequest).toHaveBeenCalledWith('/logout?scope=local', 'signed.payload.signature', {}, 'POST');
  });

  it('does not revoke or clear a session for a cross-site logout', async () => {
    const response = await POST(new Request('http://localhost/api/auth/logout', {
      method: 'POST', headers: { origin: 'https://other.test', cookie: 'cobil_operator_access=signed.payload.signature' },
    }));
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(authRequest).not.toHaveBeenCalled();
  });
});
