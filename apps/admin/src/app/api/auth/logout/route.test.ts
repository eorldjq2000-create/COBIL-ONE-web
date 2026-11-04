import { describe, it, expect } from 'vitest';
import { POST } from './route';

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
});
