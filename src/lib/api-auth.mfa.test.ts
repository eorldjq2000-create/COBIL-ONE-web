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
  it('apiClient MFA_REQUIRED 시 localStorage 삭제 및 언어별 login 이동 1회 (연속 호출 시 중복 이동 방지)', async () => {
    _resetMfaRedirectingForTest();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'MFA_REQUIRED' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    );
    vi.stubGlobal('fetch', fetchMock);

    const store: Record<string, string> = { mfa_verified_u1: '1', mfa_verified_u2: '2', keep_me: 'val' };
    const mockStorage: any = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; mockStorage[k] = v; },
      removeItem: vi.fn((k: string) => { delete store[k]; delete mockStorage[k]; }),
    };
    Object.assign(mockStorage, store);
    vi.stubGlobal('localStorage', mockStorage);

    const assignMock = vi.fn();
    vi.stubGlobal('window', {
      location: { pathname: '/ko/dashboard', assign: assignMock, href: 'http://localhost/ko/dashboard' },
      dispatchEvent: vi.fn(),
      localStorage: mockStorage,
    });

    await apiFetch('/api/protected-1');
    expect(mockStorage.removeItem).toHaveBeenCalledWith('mfa_verified_u1');
    expect(mockStorage.removeItem).toHaveBeenCalledWith('mfa_verified_u2');
    expect(mockStorage.removeItem).not.toHaveBeenCalledWith('keep_me');
    expect(assignMock).toHaveBeenCalledTimes(1);
    expect(assignMock).toHaveBeenCalledWith('/ko/login');

    await apiFetch('/api/protected-2');
    expect(assignMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
