import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('./firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, adminApp: mocks.adminApp }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })),
}));
vi.mock('./verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('./mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: vi.fn() }));

import { verifyUser, verifyIdentity, verifyTokenWithMfa } from './api-auth';
import { apiFetch, _resetMfaRedirectingForTest } from './apiClient';
import { setAuthProviderForTest } from './v2/auth';

function installUserDocument(userData: Record<string, unknown> | undefined) {
  const get = vi.fn().mockResolvedValue({ exists: userData !== undefined, data: () => userData });
  const doc = vi.fn(() => ({ get }));
  mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc })) });
  return { get, doc };
}

describe('api-auth MFA enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  });

  it('1. OTP 등록 사용자 + claim 없음 → 일반 API 401 MFA_REQUIRED', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, email_verified: true });
    installUserDocument({ company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true });

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyUser(req);
    expect(result).toEqual({ error: 'MFA_REQUIRED', status: 401 });
  });

  it('2. 허용 경로(verify-login)는 OTP 미완료 상태여도 통과', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, email_verified: true });
    const userData = { company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/auth/mfa/verify-login', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyUser(req);
    expect(result).toMatchObject({ uid: 'mfa-user-1', userData, status: 200 });
  });

  it('3. claim 과 auth_time 같음 → 통과 (200)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, mfa_auth_time: 1711000000, email_verified: true });
    const userData = { company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyUser(req);
    expect(result).toMatchObject({ uid: 'mfa-user-1', userData, status: 200 });
  });

  it('4. claim 과 auth_time 다름(새 로그인) → 401 MFA_REQUIRED', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000500, mfa_auth_time: 1711000000, email_verified: true });
    installUserDocument({ company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true });

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyUser(req);
    expect(result).toEqual({ error: 'MFA_REQUIRED', status: 401 });
  });

  it('5. OTP 미등록 사용자 → 통과 (200)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'normal-user', auth_time: 1711000000, email_verified: true });
    const userData = { company_code: 'COMP-1', role: 'staff', rank: '사원', is_approved: true, mfa_enabled: false };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyUser(req);
    expect(result).toMatchObject({ uid: 'normal-user', userData, status: 200 });
  });

  it('6. 세션쿠키 경로도 같은 판정 (미인증 시 401, claim 일치 시 200)', async () => {
    const userData = { company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true };
    installUserDocument(userData);

    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error('No bearer'));
    mocks.verifySessionCookie.mockResolvedValue({ uid: 'cookie-user', auth_time: 1711000000, email_verified: true });

    const reqUnverified = new NextRequest('http://localhost/api/test', { headers: { Cookie: 'session=session-token' } });
    const resUnverified = await verifyUser(reqUnverified);
    expect(resUnverified).toEqual({ error: 'MFA_REQUIRED', status: 401 });

    mocks.verifySessionCookie.mockResolvedValue({ uid: 'cookie-user', auth_time: 1711000000, mfa_auth_time: 1711000000, email_verified: true });
    const reqVerified = new NextRequest('http://localhost/api/test', { headers: { Cookie: 'session=session-token' } });
    const resVerified = await verifyUser(reqVerified);
    expect(resVerified).toMatchObject({ uid: 'cookie-user', userData, status: 200 });
  });

  it('7. verifyIdentity 도 verifyUser 와 같은 MFA 판정을 거침', async () => {
    const userData = { company_code: 'COMP-1', role: 'staff', is_approved: true, mfa_enabled: true };
    installUserDocument(userData);
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, email_verified: true });

    const resUnverified = await verifyIdentity(new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } }));
    expect(resUnverified).toEqual({ error: 'MFA_REQUIRED', status: 401 });

    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, mfa_auth_time: 1711000000, email_verified: true });
    const resVerified = await verifyIdentity(new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } }));
    expect(resVerified).toMatchObject({ uid: 'mfa-user-1', userData, status: 200 });
  });

  it('8. verifyTokenWithMfa: OTP 등록 + 미인증 → 401 MFA_REQUIRED', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'mfa-user-1', auth_time: 1711000000, email_verified: true });
    installUserDocument({ company_code: 'COMP-1', role: 'staff', mfa_enabled: true });

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyTokenWithMfa(req);
    expect(result).toEqual({ error: 'MFA_REQUIRED', status: 401 });
  });

  it('9. verifyTokenWithMfa: OTP 등록 + 인증 완료 → 200 { uid, decoded, userData }', async () => {
    const decoded = { uid: 'mfa-user-1', auth_time: 1711000000, mfa_auth_time: 1711000000, email_verified: true };
    mocks.verifyFirebaseIdToken.mockResolvedValue(decoded);
    const userData = { company_code: 'COMP-1', role: 'master', mfa_enabled: true };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyTokenWithMfa(req);
    expect(result).toMatchObject({ uid: 'mfa-user-1', decoded, userData, status: 200 });
  });

  it('10. verifyTokenWithMfa: 인자로 전달된 explicit token 검증', async () => {
    const decoded = { uid: 'explicit-user', auth_time: 1711000000, email_verified: true };
    mocks.verifyFirebaseIdToken.mockResolvedValue(decoded);
    const userData = { company_code: 'COMP-1', mfa_enabled: false };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/auth/set-token-cookie', { method: 'POST' });
    const result = await verifyTokenWithMfa(req, 'explicit-token-abc');
    expect(mocks.verifyFirebaseIdToken).toHaveBeenCalledWith('explicit-token-abc', 'test-project');
    expect(result).toMatchObject({ uid: 'explicit-user', decoded, userData, status: 200 });
  });

  it('11. verifyTokenWithMfa: 사용자 문서 부재 시 userData undefined 반환(에러 아님)', async () => {
    const decoded = { uid: 'new-user', auth_time: 1711000000, email_verified: true };
    mocks.verifyFirebaseIdToken.mockResolvedValue(decoded);
    installUserDocument(undefined);

    const req = new NextRequest('http://localhost/api/test', { headers: { Authorization: 'Bearer token-1' } });
    const result = await verifyTokenWithMfa(req);
    expect(result).toMatchObject({ uid: 'new-user', decoded, userData: undefined, status: 200 });
  });
});

describe('apiClient MFA_REQUIRED interceptor', () => {
  it('apiClient 403 MFA_REQUIRED 시 cobil:mfa-required 이벤트 발생 및 임의 리다이렉트 미발생 (§PGR14-AUTH)', async () => {
    _resetMfaRedirectingForTest();
    setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'dummy-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'MFA_REQUIRED' } }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const dispatchMock = vi.fn();
    const assignMock = vi.fn();
    vi.stubGlobal('window', {
      location: { pathname: '/ko/dashboard', assign: assignMock, href: 'http://localhost/ko/dashboard', origin: 'http://localhost' },
      dispatchEvent: dispatchMock,
    });

    await apiFetch('/api/v2/protected-1');
    expect(dispatchMock).toHaveBeenCalledTimes(1);
    const evt = dispatchMock.mock.calls[0][0] as CustomEvent;
    expect(evt.type).toBe('cobil:mfa-required');
    expect(assignMock).not.toHaveBeenCalled();

    await apiFetch('/api/v2/protected-2');
    expect(dispatchMock).toHaveBeenCalledTimes(2);
    expect(assignMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
