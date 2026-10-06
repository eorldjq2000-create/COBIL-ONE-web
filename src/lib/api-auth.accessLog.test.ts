import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
  recordApiAccess: vi.fn(),
}));

vi.mock('./firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, adminApp: mocks.adminApp }));
vi.mock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })) }));
vi.mock('./verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: mocks.recordApiAccess }));

import { verifyUser, verifyIdentity, verifyTokenWithMfa } from './api-auth';

function installUserDocument(userData: Record<string, unknown> | undefined) {
  const get = vi.fn().mockResolvedValue({ exists: userData !== undefined, data: () => userData });
  const doc = vi.fn(() => ({ get }));
  mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc })) });
}

describe('api-auth accessLog wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  });

  it('통과 시 recordApiAccess 호출 및 gateResult OK', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u1', auth_time: 1700000000, email_verified: true });
    const userData = { company_code: 'COMP_1', role: 'staff', is_approved: true };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/hr/staff', { headers: { Authorization: 'Bearer tok' } });
    const res = await verifyTokenWithMfa(req);

    expect(res.status).toBe(200);
    expect(mocks.recordApiAccess).toHaveBeenCalledTimes(1);
    expect(mocks.recordApiAccess).toHaveBeenCalledWith(req, '/api/hr/staff', 'u1', userData, undefined);
  });

  it('accessGate 거부 시: r=MFA_REQUIRED 전달 및 401 반환', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u1', auth_time: 1700000000, email_verified: true });
    const userData = { company_code: 'COMP_1', role: 'staff', is_approved: true, mfa_enabled: true };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/hr/staff', { headers: { Authorization: 'Bearer tok' } });
    const res = await verifyTokenWithMfa(req);

    expect(res.status).toBe(401);
    expect(res.error).toBe('MFA_REQUIRED');
    expect(mocks.recordApiAccess).toHaveBeenCalledTimes(1);
    expect(mocks.recordApiAccess).toHaveBeenCalledWith(req, '/api/hr/staff', 'u1', userData, 'MFA_REQUIRED');
  });

  it('piiMfaGate 거부 시: r=MFA_ENROLL_REQUIRED 전달', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u1', auth_time: 1700000000, email_verified: true });
    const userData = {
      company_code: 'COMP_1',
      role: 'staff',
      is_approved: true,
      custom_permissions: { canViewAllPayroll: true },
      mfa_enrolled: false,
    };
    installUserDocument(userData);

    const req = new NextRequest('http://localhost/api/hr/payroll', { headers: { Authorization: 'Bearer tok' } });
    const res = await verifyTokenWithMfa(req);

    expect(res.status).toBe(403);
    expect(res.error).toBe('MFA_ENROLL_REQUIRED');
    expect(mocks.recordApiAccess).toHaveBeenCalledTimes(1);
    expect(mocks.recordApiAccess).toHaveBeenCalledWith(req, '/api/hr/payroll', 'u1', userData, 'MFA_ENROLL_REQUIRED');
  });

  it('verifyUser 및 verifyIdentity 경유 시 각 1회만 호출 (이중 기록 없음)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u1', auth_time: 1700000000, email_verified: true });
    const userData = { company_code: 'COMP_1', role: 'admin', is_approved: true };
    installUserDocument(userData);

    const req1 = new NextRequest('http://localhost/api/hr/staff', { headers: { Authorization: 'Bearer tok' } });
    await verifyUser(req1);
    expect(mocks.recordApiAccess).toHaveBeenCalledTimes(1);

    mocks.recordApiAccess.mockClear();
    const req2 = new NextRequest('http://localhost/api/hr/staff', { headers: { Authorization: 'Bearer tok' } });
    await verifyIdentity(req2);
    expect(mocks.recordApiAccess).toHaveBeenCalledTimes(1);
  });
});
