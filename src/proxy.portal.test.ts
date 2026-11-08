import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  adminApp: mocks.adminApp,
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })),
}));
vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: vi.fn() }));

import { proxy } from './proxy';
import { resolveUidFromRequest, verifyUser } from './lib/api-auth';

function makeJwt(payload: Record<string, unknown>): string {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${h}.${p}.fakeSignature`;
}

describe('Proxy Portal UX Guard & Boundary Test (§2-2 ⑨, §9-A A-3 8)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
  });

  it('GET /ko/dashboard with portal session cookie redirects 307 to /ko/portal/login and clears cookies', async () => {
    const portalToken = makeJwt({ uid: 'p-1', portal: true });
    const req = new NextRequest('http://localhost:3000/ko/dashboard', {
      headers: { cookie: `session=${portalToken}` },
    });

    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/portal/login');

    const setCookieHeaders = res.headers.getSetCookie();
    expect(setCookieHeaders.some(c => c.startsWith('session='))).toBe(true);
    expect(setCookieHeaders.some(c => c.startsWith('cobil_auth_token='))).toBe(true);
  });

  it('GET /ko/dashboard with cobil_auth_token portal cookie redirects 307 to /ko/portal/login and clears cookies', async () => {
    const portalToken = makeJwt({ uid: 'p-2', portal: 'true' });
    const req = new NextRequest('http://localhost:3000/ko/dashboard', {
      headers: { cookie: `cobil_auth_token=${portalToken}` },
    });

    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/portal/login');
  });

  it('same request with internal payload (no portal key) follows normal behavior', async () => {
    const internalToken = makeJwt({ uid: 'internal-1', role: 'admin' });
    const req = new NextRequest('http://localhost:3000/ko/dashboard', {
      headers: { cookie: `session=${internalToken}` },
    });

    const res = await proxy(req);
    expect(res.status).not.toBe(307);
  });

  it('/ko/portal/login does not trigger internal redirection', async () => {
    const req = new NextRequest('http://localhost:3000/ko/portal/login');
    const res = await proxy(req);
    expect(res.headers.get('location')).not.toBe('http://localhost:3000/ko/login');
  });

  it('corrupted or invalid base64 cookie does not throw and maintains normal behavior', async () => {
    const req = new NextRequest('http://localhost:3000/ko/dashboard', {
      headers: { cookie: 'session=corrupted.notbase64' },
    });

    const res = await proxy(req);
    expect(res.status).not.toBe(307);
  });

  it('boundary assertion: forged cookie (portal stripped) passes proxy but fails at API (401), while real portal token gets 403', async () => {
    // 1) 위조 쿠키: payload 에서 portal 을 지움
    const forgedToken = makeJwt({ uid: 'attacker', email: 'attacker@evil.com' });
    const proxyReq = new NextRequest('http://localhost:3000/ko/dashboard', {
      headers: { cookie: `session=${forgedToken}` },
    });

    // 프록시는 서명 검증이 없으므로 통과함 (단언: UX 방어일 뿐 보안 경계 아님)
    const proxyRes = await proxy(proxyReq);
    expect(proxyRes.status).not.toBe(307);

    // 2) 그 위조 쿠키로 API 호출 시: session cookie 검증 실패로 401
    mocks.verifySessionCookie.mockRejectedValue(new Error('Invalid session cookie signature'));
    const apiReqForged = new NextRequest('http://localhost:3000/api/sales/receivables', {
      headers: { cookie: `session=${forgedToken}` },
    });
    const authResForged = await resolveUidFromRequest(apiReqForged);
    expect(authResForged.status).toBe(401);

    // 3) 진짜 포털 토큰 Bearer 로 API 호출 시: 403 PORTAL_ACCOUNT
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'portal-user', portal: true });
    const apiReqPortal = new NextRequest('http://localhost:3000/api/sales/receivables', {
      headers: { authorization: 'Bearer valid.portal.token' },
    });
    const authResPortal = await verifyUser(apiReqPortal);
    expect(authResPortal.status).toBe(403);
    expect(authResPortal.error).toBe('PORTAL_ACCOUNT');
  });

  it('passes through /auth/callback without language prefix redirect (§PGR14-AUTH)', async () => {
    const req = new NextRequest('http://localhost:3000/auth/callback?code=test-code');
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });
});
