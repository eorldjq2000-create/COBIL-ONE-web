import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  revokeRefreshTokens: vi.fn().mockResolvedValue(undefined),
  deleteUser: vi.fn().mockResolvedValue(undefined),
  adminApp: {},
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    revokeRefreshTokens: mocks.revokeRefreshTokens,
    deleteUser: mocks.deleteUser,
  })),
}));

vi.mock('../firebase-admin', () => ({
  adminApp: mocks.adminApp,
}));

import {
  hashGrantCode,
  generate6DigitCode,
  issueSupportGrant,
  getActiveSupportAccess,
  revokeSupportGrant,
  terminateActiveSupportSession,
  closeImpersonationSession,
} from './supportAccessService';

describe('supportAccessService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates 6 digit code and hashes consistently with sha256', () => {
    const code = generate6DigitCode();
    expect(code).toMatch(/^\d{6}$/);
    const hash1 = hashGrantCode(code);
    const hash2 = hashGrantCode(code);
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it('issues support grant revoking prior open grants', async () => {
    const batchUpdate = vi.fn();
    const batchSet = vi.fn();
    const batchCommit = vi.fn().mockResolvedValue(undefined);
    const mockBatch = { update: batchUpdate, set: batchSet, commit: batchCommit };

    const priorDoc = { ref: { id: 'prior-1' } };
    const mockDb: any = {
      collection: vi.fn(() => ({
        where: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue([priorDoc]),
        doc: vi.fn(() => ({ id: 'new-grant-id' })),
      })),
      batch: vi.fn(() => mockBatch),
    };

    const res = await issueSupportGrant(mockDb, 'corp-a', 'user-1', 60);
    expect(res.grant_id).toBe('new-grant-id');
    expect(res.max_minutes).toBe(60);
    expect(res.code).toMatch(/^\d{6}$/);
    expect(batchUpdate).toHaveBeenCalledWith(priorDoc.ref, expect.objectContaining({ status: 'REVOKED' }));
    expect(batchSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      company_code: 'corp-a',
      granted_by: 'user-1',
      max_minutes: 60,
      status: 'OPEN',
    }));
    expect(batchCommit).toHaveBeenCalled();
  });

  it('returns active grant and active session when not expired', async () => {
    const future = new Date(Date.now() + 60000);
    const grantDoc = {
      id: 'g-1',
      data: () => ({ company_code: 'corp-a', granted_by: 'u-1', max_minutes: 30, status: 'OPEN', expires_at: future }),
    };
    const sessionDoc = {
      id: 's-1',
      ref: { update: vi.fn() },
      data: () => ({ company_code: 'corp-a', admin_uid: 'adm-1', status: 'ACTIVE', expires_at: future }),
    };

    const mockDb: any = {
      collection: vi.fn((col: string) => ({
        where: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue(col === 'ImpersonationGrants' ? { forEach: (fn: any) => [grantDoc].forEach(fn) } : { docs: [sessionDoc] }),
      })),
    };

    const res = await getActiveSupportAccess(mockDb, 'corp-a');
    expect(res.active_grant?.grant_id).toBe('g-1');
    expect(res.active_session?.sid).toBe('s-1');
  });

  it('만료된 세션은 getActiveSupportAccess 시점에 closeImpersonationSession(EXPIRED)을 호출하고 계정을 정리한다', async () => {
    const past = new Date(Date.now() - 60000);
    const sessionUpdate = vi.fn().mockResolvedValue(undefined);
    const sessionDoc = {
      id: 'expired-sid',
      ref: { update: sessionUpdate },
      data: () => ({ company_code: 'corp-a', admin_uid: 'adm-1', status: 'ACTIVE', expires_at: past }),
    };

    const mockDb: any = {
      collection: vi.fn((col: string) => ({
        where: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue(col === 'ImpersonationGrants' ? { forEach: () => {} } : { docs: [sessionDoc] }),
      })),
    };

    const res = await getActiveSupportAccess(mockDb, 'corp-a');
    expect(res.active_session).toBeNull();
    expect(sessionUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'EXPIRED', ended_by: 'EXPIRED' }));
    expect(mocks.revokeRefreshTokens).toHaveBeenCalledWith('imp_expired-sid');
    expect(mocks.deleteUser).toHaveBeenCalledWith('imp_expired-sid');
  });

  it('revokes open grants and terminates active sessions with auth cleanup', async () => {
    const batchUpdate = vi.fn();
    const batchCommit = vi.fn().mockResolvedValue(undefined);
    const mockBatch = { update: batchUpdate, commit: batchCommit };

    const sessionUpdate = vi.fn().mockResolvedValue(undefined);
    const mockSessionDoc = {
      id: 'sess-abc',
      ref: { update: sessionUpdate },
    };

    const mockDb: any = {
      collection: vi.fn((col: string) => ({
        where: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue(col === 'ImpersonationGrants' ? [{ ref: { id: 'd-1' } }] : { docs: [mockSessionDoc] }),
      })),
      batch: vi.fn(() => mockBatch),
    };

    const revokeRes = await revokeSupportGrant(mockDb, 'corp-a', 'u-admin');
    expect(revokeRes.revoked_count).toBe(1);

    const termRes = await terminateActiveSupportSession(mockDb, 'corp-a', 'CUSTOMER');
    expect(termRes.terminated_count).toBe(1);
    expect(sessionUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'ENDED', ended_by: 'CUSTOMER' }));
    expect(mocks.revokeRefreshTokens).toHaveBeenCalledWith('imp_sess-abc');
    expect(mocks.deleteUser).toHaveBeenCalledWith('imp_sess-abc');
  });

  it('deleteUser 실패(예: 이미 삭제됨) 시에도 에러를 던지지 않고 무시한다', async () => {
    mocks.deleteUser.mockRejectedValueOnce(new Error('auth/user-not-found'));
    const sessionUpdate = vi.fn().mockResolvedValue(undefined);
    const mockRef: any = { update: sessionUpdate };

    await expect(closeImpersonationSession(mockRef, 'sess-none', 'CUSTOMER')).resolves.not.toThrow();
    expect(sessionUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'ENDED' }));
  });
});
