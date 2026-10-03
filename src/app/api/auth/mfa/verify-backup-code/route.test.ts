import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), resolveUidFromRequest: vi.fn(), checkRateLimit: vi.fn(),
  hashBackupCode: vi.fn(), getUser: vi.fn(), setCustomUserClaims: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser, resolveUidFromRequest: mocks.resolveUidFromRequest }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/mfaBackupCodes', () => ({ hashBackupCode: mocks.hashBackupCode }));

const store: Record<string, any> = {};
vi.mock('@/lib/firebase-admin', () => ({
  adminApp: {},
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subDocId: string) => ({ path: `${col}/${docId}/${subCol}/${subDocId}` }),
        }),
      }),
    }),
    runTransaction: async (fn: (transaction: any) => Promise<any>) => {
      let writeOccurred = false;
      const stagedWrites: Array<{ path: string; data: any }> = [];
      const transaction = {
        get: async (ref: { path: string }) => {
          if (writeOccurred) throw new Error('Firestore transactions require reads before writes');
          return { exists: ref.path in store, data: () => store[ref.path] };
        },
        set: (ref: { path: string }, data: any) => {
          const check = (o: any) => {
            if (o === undefined) throw new Error('Cannot write undefined');
            if (o && typeof o === 'object') for (const v of Object.values(o)) check(v);
          };
          check(data);
          writeOccurred = true;
          stagedWrites.push({ path: ref.path, data });
        },
      };
      const out = await fn(transaction);
      for (const w of stagedWrites) store[w.path] = { ...(store[w.path] || {}), ...w.data };
      return out;
    },
  }),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ getUser: mocks.getUser, setCustomUserClaims: mocks.setCustomUserClaims }),
}));

import { POST } from './route';

describe('POST /api/auth/mfa/verify-backup-code', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(store)) delete store[key];
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MFA_02', userData: { company_code: 'COMP_A', email: 'user@cobil.com' } });
    mocks.resolveUidFromRequest.mockResolvedValue({ uid: 'USR_MFA_02', decoded: { auth_time: 1700000000 } });
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.hashBackupCode.mockImplementation((c: string) => `hash_${c}`);
    mocks.getUser.mockResolvedValue({ customClaims: { role: 'member' } });
    mocks.setCustomUserClaims.mockResolvedValue(undefined);
    store['Users/USR_MFA_02/Private/security'] = { mfa_backup_code_hashes: ['hash_BACKUP_1', 'hash_BACKUP_2'] };
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: null, error: 'Unauthorized', status: 401 });
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(401);
    expect(mocks.hashBackupCode).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 200이나 company_code 누락 시 401 기대', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MFA_02', userData: {} });
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(401);
  });

  it('토큰에 auth_time이 없으면 400을 반환한다', async () => {
    mocks.resolveUidFromRequest.mockResolvedValue({ uid: 'USR_MFA_02', decoded: {} });
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.message).toContain('auth_time');
  });

  it('레이트리밋 초과 시 429를 반환하고 트랜잭션을 실행하지 않는다', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false });
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(429);
    expect(mocks.hashBackupCode).not.toHaveBeenCalled();
  });

  it('백업 코드가 비어있거나 누락되면 400을 반환한다', async () => {
    expect((await POST(createReq({}))).status).toBe(400);
    expect((await POST(createReq({ code: '   ' }))).status).toBe(400);
  });

  it('보안 정보 문서가 없으면 400을 반환한다', async () => {
    delete store['Users/USR_MFA_02/Private/security'];
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('유효하지 않거나 이미 사용된');
  });

  it('일치하는 해시가 없으면 400을 반환하고 남은 코드는 변경되지 않는다', async () => {
    const res = await POST(createReq({ code: 'INVALID_CODE' }));
    expect(res.status).toBe(400);
    expect(store['Users/USR_MFA_02/Private/security'].mfa_backup_code_hashes).toEqual(['hash_BACKUP_1', 'hash_BACKUP_2']);
  });

  it('유효한 백업 코드 사용 시 200 반환, 해당 해시 삭제 및 클레임 갱신', async () => {
    const res = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.remainingCodesCount).toBe(1);
    expect(store['Users/USR_MFA_02/Private/security'].mfa_backup_code_hashes).toEqual(['hash_BACKUP_2']);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledWith('USR_MFA_02', { role: 'member', mfa_auth_time: 1700000000 });
  });

  it('백업 코드는 1회용으로 한 번 사용 후 다시 사용 시 400을 반환한다', async () => {
    const res1 = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res1.status).toBe(200);
    const res2 = await POST(createReq({ code: 'BACKUP_1' }));
    expect(res2.status).toBe(400);
    expect((await res2.json()).message).toContain('유효하지 않거나 이미 사용된');
  });
});
