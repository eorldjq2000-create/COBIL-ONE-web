import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  adminDb: {
    collection: vi.fn(),
  },
  createCustomToken: vi.fn(),
  revokeRefreshTokens: vi.fn(),
  getAdminApp: vi.fn(),
  verifyAdminMfaAttempt: vi.fn(),
  isStepUpFresh: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mocks.adminDb,
  getAdminApp: mocks.getAdminApp,
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    createCustomToken: mocks.createCustomToken,
    revokeRefreshTokens: mocks.revokeRefreshTokens,
  })),
}));
vi.mock('@/lib/auth/stepUp', () => ({
  isStepUpFresh: mocks.isStepUpFresh,
}));
vi.mock('@/lib/auth/adminMfaStore', () => ({
  verifyAdminMfaAttempt: mocks.verifyAdminMfaAttempt,
}));

import {
  hashGrantCode,
  startImpersonationSession,
  endImpersonationSession,
  listImpersonationSessions,
} from './adminImpersonationService';

describe('Admin Impersonation Service', () => {
  const dummyAdmin: any = { uid: 'adm-99', email: 'adm@cobil.kr', role: 'admin', sessionToken: 'tok' };
  const future = new Date(Date.now() + 86400000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fails start when MFA is not fresh and mfa_code is missing', async () => {
    mocks.isStepUpFresh.mockReturnValue(false);

    await expect(
      startImpersonationSession({ company_code: 'cc-1', code: '123456' }, dummyAdmin)
    ).rejects.toThrow('MFA_REQUIRED');
  });

  it('fails start when MFA verification fails', async () => {
    mocks.isStepUpFresh.mockReturnValue(false);
    mocks.verifyAdminMfaAttempt.mockResolvedValue({ outcome: 'failed' });

    await expect(
      startImpersonationSession({ company_code: 'cc-1', code: '123456', mfa_code: '999999' }, dummyAdmin)
    ).rejects.toThrow('MFA_FAILED');
  });

  it('fails start when grant code does not match any open grant', async () => {
    mocks.isStepUpFresh.mockReturnValue(true);
    mocks.adminDb.collection.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [] }),
    });

    await expect(
      startImpersonationSession({ company_code: 'cc-1', code: '123456' }, dummyAdmin)
    ).rejects.toThrow('INVALID_GRANT_CODE');
  });

  it('fails start when grant is expired', async () => {
    mocks.isStepUpFresh.mockReturnValue(true);
    const past = new Date(Date.now() - 1000);
    const updateFn = vi.fn().mockResolvedValue(undefined);
    const grantDoc = {
      id: 'g-1',
      data: () => ({ code_hash: hashGrantCode('123456'), expires_at: past, granted_by: 'cust-1' }),
      ref: { update: updateFn },
    };
    mocks.adminDb.collection.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [grantDoc] }),
    });

    await expect(
      startImpersonationSession({ company_code: 'cc-1', code: '123456' }, dummyAdmin)
    ).rejects.toThrow('GRANT_EXPIRED');
    expect(updateFn).toHaveBeenCalledWith({ status: 'EXPIRED' });
  });

  it('successfully starts session, transitions grant to USED, and mints custom token', async () => {
    mocks.isStepUpFresh.mockReturnValue(true);
    const grantUpdate = vi.fn().mockResolvedValue(undefined);
    const grantDoc = {
      id: 'g-1',
      data: () => ({
        code_hash: hashGrantCode('654321'),
        expires_at: future,
        granted_by: 'cust-1',
        max_minutes: 60,
      }),
      ref: { update: grantUpdate },
    };

    const sessionSet = vi.fn().mockResolvedValue(undefined);
    const sessionDocRef = { id: 'sid-123', set: sessionSet };

    mocks.adminDb.collection.mockImplementation((col: string) => {
      if (col === 'ImpersonationGrants') {
        return {
          where: vi.fn().mockReturnThis(),
          get: vi.fn().mockResolvedValue({ docs: [grantDoc] }),
        };
      }
      if (col === 'ImpersonationSessions') {
        return { doc: vi.fn(() => sessionDocRef) };
      }
      return {};
    });
    mocks.createCustomToken.mockResolvedValue('firebase-custom-token-xyz');

    const result = await startImpersonationSession(
      { company_code: 'cc-1', code: '654321' },
      dummyAdmin
    );

    expect(grantUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'USED', used_by_admin: 'adm-99' }));
    expect(sessionSet).toHaveBeenCalledWith(expect.objectContaining({
      sid: 'sid-123',
      grant_id: 'g-1',
      company_code: 'cc-1',
      admin_uid: 'adm-99',
      target_uid: 'cust-1',
      status: 'ACTIVE',
    }));
    expect(mocks.createCustomToken).toHaveBeenCalledWith('imp_sid-123', expect.objectContaining({
      imp: true,
      cc: 'cc-1',
      admin: 'adm-99',
      sid: 'sid-123',
      target_uid: 'cust-1',
    }));
    expect(result.custom_token).toBe('firebase-custom-token-xyz');
    expect(result.session.sid).toBe('sid-123');
  });

  it('ends active session and revokes refresh tokens', async () => {
    const updateFn = vi.fn().mockResolvedValue(undefined);
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ status: 'ACTIVE' }),
        }),
        update: updateFn,
      })),
    });

    const res = await endImpersonationSession('sid-123', dummyAdmin);
    expect(res.ok).toBe(true);
    expect(updateFn).toHaveBeenCalledWith(expect.objectContaining({
      status: 'ENDED',
      ended_by: 'ADMIN',
      ended_by_admin: 'adm-99',
    }));
    expect(mocks.revokeRefreshTokens).toHaveBeenCalledWith('imp_sid-123');
  });

  it('lists recent impersonation sessions', async () => {
    const sessionDocs = [
      { id: 's-1', data: () => ({ company_code: 'cc-1', admin_uid: 'adm-1', started_at: future, expires_at: future, status: 'ACTIVE' }) },
    ];
    mocks.adminDb.collection.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: sessionDocs }),
    });

    const list = await listImpersonationSessions('cc-1');
    expect(list).toHaveLength(1);
    expect(list[0].sid).toBe('s-1');
  });
});
