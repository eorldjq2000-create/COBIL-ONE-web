import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ADMIN_MFA_CLAIM } from './auth/adminMfaPolicy';

vi.mock('./verify-firebase-token', () => ({
  verifyFirebaseIdToken: vi.fn(),
}));

const mockUserDocGet = vi.fn();
const mockAdminDocGet = vi.fn();
const mockAdminDocUpdate = vi.fn().mockResolvedValue({});

vi.mock('./firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => ({
      doc: vi.fn((_id: string) => {
        if (col === 'Users') return { get: mockUserDocGet };
        if (col === 'Admins') return { get: mockAdminDocGet, update: mockAdminDocUpdate };
        return { get: vi.fn(), update: vi.fn() };
      }),
    })),
  },
}));

import { verifyAdmin } from './api-auth';
import { verifyFirebaseIdToken } from './verify-firebase-token';

describe('api-auth verifyAdmin', () => {
  const origMfaSecret = process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  const validSecret32 = '0123456789abcdef0123456789abcdef';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = validSecret32;
  });

  afterEach(() => {
    if (origMfaSecret !== undefined) process.env.ADMIN_MFA_ENCRYPTION_SECRET = origMfaSecret;
    else delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  });

  it('1. should return 401 Unauthorized if Authorization header is missing', async () => {
    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: {} });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(401);
    expect(result.error).toBe('Unauthorized');
  });

  it('2. should return 403 Forbidden if user role is not admin', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'user_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'staff' }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer valid_id_token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(403);
    expect(result.error).toContain('Forbidden');
  });

  it('3. should return 200 with uid, userData and mfa if user has admin role and valid Admins doc', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin', email: 'admin@cobil.kr' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_grace_started_at: new Date(), mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer valid_admin_token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(200);
    expect(result.uid).toBe('admin_123');
    expect(result.userData?.email).toBe('admin@cobil.kr');
    expect(result.mfa?.outcome).toBe('grace');
  });

  it('4. Admins 문서 부재 -> 403 AUTH_FORBIDDEN_ADMIN_DOC_MISSING 반환', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: false });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(403);
    expect(result.error).toBe('AUTH_FORBIDDEN_ADMIN_DOC_MISSING');
  });

  it('5. 등록자 클레임 불일치 -> 401 AUTH_MFA_REQUIRED 반환', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(401);
    expect(result.error).toBe('AUTH_MFA_REQUIRED');
  });

  it('6. 유예 만료 (4회차 로그인) -> 401 AUTH_MFA_ENROLL_REQUIRED 반환', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: false, mfa_grace_started_at: new Date(Date.now() - 1000), mfa_grace_logins: 3, mfa_grace_last_auth_time: 1699999000 }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(401);
    expect(result.error).toBe('AUTH_MFA_ENROLL_REQUIRED');
  });

  it('7. 등록자 + env 미설정 -> 503 ADMIN_MFA_NOT_CONFIGURED 반환', async () => {
    delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const result = await verifyAdmin(request);
    expect(result.status).toBe(503);
    expect(result.error).toBe('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('8. mfaPending: true -> 401 없이 200 반환 (명시적 옵션만 허용)', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });

    const reqOpts = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const resOpts = await verifyAdmin(reqOpts, { mfaPending: true });
    expect(resOpts.status).toBe(200);
    expect(resOpts.mfa?.outcome).toBe('challenge');
  });

  it('8-1. /api/admin/mfa-export 및 mfa 경로여도 mfaPending 옵션 없으면 강제 대상 (음성 테스트)', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_123', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });

    const reqExport = new NextRequest('http://localhost:3000/api/admin/mfa-export', { headers: { Authorization: 'Bearer token' } });
    const resExport = await verifyAdmin(reqExport);
    expect(resExport.status).toBe(401);
    expect(resExport.error).toBe('AUTH_MFA_REQUIRED');

    const reqMfaNoOpt = new NextRequest('http://localhost:3000/api/admin/mfa/status', { headers: { Authorization: 'Bearer token' } });
    const resMfaNoOpt = await verifyAdmin(reqMfaNoOpt);
    expect(resMfaNoOpt.status).toBe(401);
    expect(resMfaNoOpt.error).toBe('AUTH_MFA_REQUIRED');
  });

  it('9. 미등록 첫 호출 -> Admins 문서에 유예 patch update 1회 호출', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_first', auth_time: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({}) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    await verifyAdmin(request);
    expect(mockAdminDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }));
  });

  it('10. 토큰 디코드 결과에 auth_time 및 커스텀 클레임 보존 검증', async () => {
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: 'admin_mfa_ok', auth_time: 1700000000, [ADMIN_MFA_CLAIM]: 1700000000 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });

    const request = new NextRequest('http://localhost:3000/api/admin/system', { headers: { Authorization: 'Bearer token' } });
    const res = await verifyAdmin(request);
    expect(res.status).toBe(200);
    expect(res.mfa?.outcome).toBe('ok');
  });
});
