import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyIdToken,
  mockVerifyFirebaseIdToken,
  mockUserDocGet,
  mockAdminDocGet,
  mockAdminDocUpdate,
} = vi.hoisted(() => {
  const mockVerifyIdToken = vi.fn();
  const mockVerifyFirebaseIdToken = vi.fn();
  const mockUserDocGet = vi.fn();
  const mockAdminDocGet = vi.fn();
  const mockAdminDocUpdate = vi.fn().mockResolvedValue({});
  return {
    mockVerifyIdToken,
    mockVerifyFirebaseIdToken,
    mockUserDocGet,
    mockAdminDocGet,
    mockAdminDocUpdate,
  };
});

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mockVerifyFirebaseIdToken,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(() => ({})),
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

import { verifyAdmin as verifyAdminApiAuth } from '@/lib/api-auth';
import { verifyAdmin as verifyAdminHelper } from '@/lib/auth/verifyAdmin';

describe('Blocked and Withdrawn Admin Access Control', () => {
  const origMfaSecret = process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  const validSecret32 = '0123456789abcdef0123456789abcdef';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = validSecret32;
    mockAdminDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        superAdmin: true,
        mfa_grace_started_at: new Date(),
        mfa_grace_logins: 1,
        mfa_grace_last_auth_time: 1700000000,
      }),
    });
  });

  afterEach(() => {
    if (origMfaSecret !== undefined) process.env.ADMIN_MFA_ENCRYPTION_SECRET = origMfaSecret;
    else delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  });

  describe('1. api-auth verifyAdmin', () => {
    const createReq = () =>
      new NextRequest('http://localhost:3000/api/admin/test', {
        headers: { Authorization: 'Bearer test_token' },
      });

    it('is_blocked === true → 403 ACCOUNT_BLOCKED', async () => {
      mockVerifyFirebaseIdToken.mockResolvedValue({ uid: 'admin_blocked', auth_time: 1700000000 } as any);
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', is_blocked: true }),
      });

      const result = await verifyAdminApiAuth(createReq());
      expect(result.status).toBe(403);
      expect(result.error).toBe('ACCOUNT_BLOCKED');
    });

    it('status === WITHDRAWN → 403 ACCOUNT_WITHDRAWN', async () => {
      mockVerifyFirebaseIdToken.mockResolvedValue({ uid: 'admin_withdrawn_status', auth_time: 1700000000 } as any);
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', status: 'WITHDRAWN' }),
      });

      const result = await verifyAdminApiAuth(createReq());
      expect(result.status).toBe(403);
      expect(result.error).toBe('ACCOUNT_WITHDRAWN');
    });

    it('is_withdrawn === true → 403 ACCOUNT_WITHDRAWN', async () => {
      mockVerifyFirebaseIdToken.mockResolvedValue({ uid: 'admin_withdrawn_flag', auth_time: 1700000000 } as any);
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', is_withdrawn: true }),
      });

      const result = await verifyAdminApiAuth(createReq());
      expect(result.status).toBe(403);
      expect(result.error).toBe('ACCOUNT_WITHDRAWN');
    });

    it('정상 관리자 → 200 통과', async () => {
      mockVerifyFirebaseIdToken.mockResolvedValue({ uid: 'admin_active', auth_time: 1700000000 } as any);
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', email: 'admin@cobil.kr' }),
      });

      const result = await verifyAdminApiAuth(createReq());
      expect(result.status).toBe(200);
      expect(result.uid).toBe('admin_active');
    });
  });

  describe('2. lib/auth verifyAdmin', () => {
    const createReq = () =>
      new Request('http://localhost:3000/api/admin/test', {
        headers: { Authorization: 'Bearer test_token' },
      });

    it('is_blocked === true → 403 AUTH_FORBIDDEN: ACCOUNT_BLOCKED throw', async () => {
      mockVerifyIdToken.mockResolvedValue({ uid: 'admin_blocked', auth_time: 1700000000 });
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', is_blocked: true }),
      });

      await expect(verifyAdminHelper(createReq())).rejects.toMatchObject({
        message: 'AUTH_FORBIDDEN: ACCOUNT_BLOCKED',
        status: 403,
      });
    });

    it('status === WITHDRAWN → 403 AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN throw', async () => {
      mockVerifyIdToken.mockResolvedValue({ uid: 'admin_withdrawn_status', auth_time: 1700000000 });
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', status: 'WITHDRAWN' }),
      });

      await expect(verifyAdminHelper(createReq())).rejects.toMatchObject({
        message: 'AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN',
        status: 403,
      });
    });

    it('is_withdrawn === true → 403 AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN throw', async () => {
      mockVerifyIdToken.mockResolvedValue({ uid: 'admin_withdrawn_flag', auth_time: 1700000000 });
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', is_withdrawn: true }),
      });

      await expect(verifyAdminHelper(createReq())).rejects.toMatchObject({
        message: 'AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN',
        status: 403,
      });
    });

    it('정상 관리자 → 정상 세션 반환', async () => {
      mockVerifyIdToken.mockResolvedValue({ uid: 'admin_active', email: 'admin@cobil.kr', auth_time: 1700000000 });
      mockUserDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ role: 'admin', email: 'admin@cobil.kr' }),
      });

      const session = await verifyAdminHelper(createReq());
      expect(session.uid).toBe('admin_active');
      expect(session.role).toBe('admin');
    });
  });
});
