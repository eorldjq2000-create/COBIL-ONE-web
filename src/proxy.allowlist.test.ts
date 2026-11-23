import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

function internalJwt(): string {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ sub: 'u-internal' })).toString('base64url');
  return `${h}.${p}.fakeSignature`;
}

const PROTECTED = [
  '/ko/approval', '/ko/staff', '/ko/board/notice', '/ko/ehs', '/ko/system-notices', '/ko/support',
  '/ko/orders/sales-orders', '/ko/mobile/dashboard', '/ko/meetings', '/en/billing', '/ja/service',
  '/ko/maintenance-preview', '/ko/no-such-screen', '/ko/registerx', '/ko/portalx',
];
const PUBLIC = [
  '/ko', '/ko/login', '/ko/register', '/ko/register-staff', '/ko/forgot-password', '/ko/verify-email',
  '/ko/join-company', '/ko/pending-approval', '/ko/apply', '/ko/mfa-recovery', '/ko/privacy',
  '/ko/terms', '/ko/refund', '/ko/portal/login', '/ko/auth/action', '/en/login',
  '/ko/forbidden', '/ko/unauthorized',
];

describe('proxy 공개 화면 허용목록 (PGR114, 작업목록 A2)', () => {
  it.each(PROTECTED)('미로그인 %s 는 로그인으로 307', async (path) => {
    const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(res.status).toBe(307);
    // 로그인 화면 언어는 경로가 아니라 쿠키·브라우저 언어·기본 ko 순(getLocale, src/proxy.ts:28) — 기존 동작 그대로
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/login');
  });

  it.each(PUBLIC)('미로그인 %s 는 로그인으로 보내지 않는다', async (path) => {
    const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(res.headers.get('location') ?? '').not.toContain('/login');
    expect(res.status).toBe(200);
  });

  it('로그인 쿠키가 있으면 나열에 없던 화면(/ko/approval)도 통과한다', async () => {
    const req = new NextRequest('http://localhost:3000/ko/approval', {
      headers: { cookie: `session=${internalJwt()}` },
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('로케일 없는 보호 화면(/approval)도 미로그인이면 로그인으로 307', async () => {
    const res = await proxy(new NextRequest('http://localhost:3000/approval'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/login');
  });
});
