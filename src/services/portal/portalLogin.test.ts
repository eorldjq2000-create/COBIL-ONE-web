import { describe, it, expect, vi, beforeEach } from 'vitest';
import { portalLogin } from './portalLogin';
import * as pwModule from '@/lib/portal/password';
import * as logModule from '@/lib/portal/portalAccessLog';
import * as rateLimitModule from '@/lib/rateLimit';

describe('portalLogin service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(rateLimitModule, 'checkRateLimit').mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: 0 });
  });

  const baseCred = { v: 1, algo: 'scrypt', N: 32768, r: 8, p: 3, keylen: 32, salt: 'c2FsdA==', hash: 'aGFzaA==', cred_version: 1 };
  const baseUser = { email: 'user@example.com', status: 'ACTIVE', company_code: 'COMP1', client_id: 'CLI1', session_version: 3, lock: {} };

  function buildMockEnv(overrides?: { user?: any; cred?: any; company?: any; client?: any; authEmail?: string }) {
    const user = overrides?.user !== undefined ? overrides.user : baseUser;
    const cred = overrides?.cred !== undefined ? overrides.cred : baseCred;
    const company = overrides?.company !== undefined ? overrides.company : { status: 'ACTIVE' };
    const client = overrides?.client !== undefined ? overrides.client : { status: 'ACTIVE' };
    const callOrder: string[] = [];

    const makeDocRef = (type: string) => ({
      _type: type,
      get: async () => {
        if (type === 'comp') return { exists: !!company, data: () => company };
        if (type === 'client') return { exists: !!client, data: () => client };
        if (type === 'user') return { exists: !!user, data: () => user };
        if (type === 'cred') return { exists: !!cred, data: () => cred };
        if (type === 'dev') return { exists: true, data: () => ({ items: [] }) };
        return { exists: false, data: () => ({}) };
      },
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(sub === 'Private' ? (subId === 'credential' ? 'cred' : 'dev') : 'client'),
      }),
    });

    const db: any = {
      collection: (col: string) => ({
        where: () => ({ limit: () => ({ get: async () => ({ empty: !user, docs: user ? [{ id: 'uid1', data: () => user }] : [] }) }) }),
        doc: (_id: string) => makeDocRef(col === 'Companies' ? 'comp' : 'user'),
      }),
      runTransaction: async (fn: any) => {
        callOrder.push('tx_start');
        const tx = {
          get: async (ref: any) => ref.get(),
          update: vi.fn(), set: vi.fn(),
        };
        const res = await fn(tx);
        callOrder.push('tx_end');
        return res;
      },
    };

    const adminAuth: any = {
      getUser: vi.fn().mockImplementation(async () => {
        callOrder.push('getUser');
        return { email: overrides?.authEmail ?? 'user@example.com' };
      }),
      updateUser: vi.fn().mockImplementation(async () => {
        callOrder.push('updateUser');
      }),
      createCustomToken: vi.fn().mockImplementation(async (_uid, claims) => {
        callOrder.push('createCustomToken');
        return `token-${claims.sv}`;
      }),
    };

    const logSpy = vi.spyOn(logModule, 'writePortalAccessLog').mockImplementation(async () => {
      callOrder.push('writeLog');
      return {} as any;
    });

    return { db, adminAuth, logSpy, callOrder };
  }

  it('없는 이메일 -> 가짜 해시 1회, 401, 쓰기 0, 기록 0', async () => {
    const fakeSpy = vi.spyOn(pwModule, 'fakeVerifyPortalPassword').mockResolvedValue({ ok: false, needsRehash: false });
    const { db, adminAuth, logSpy } = buildMockEnv({ user: null });
    await expect(portalLogin(db, adminAuth, { body: { email: 'none@example.com', password: 'Password123!' } }))
      .rejects.toThrow('이메일 또는 비밀번호가 맞지 않습니다');
    expect(fakeSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledTimes(0);
  });

  it('형식 오류 -> 해시 0회', async () => {
    const fakeSpy = vi.spyOn(pwModule, 'fakeVerifyPortalPassword');
    const verifySpy = vi.spyOn(pwModule, 'verifyPortalPassword');
    const { db, adminAuth } = buildMockEnv();
    await expect(portalLogin(db, adminAuth, { body: { email: 'user@example.com', password: 'p', extra: 1 } })).rejects.toThrow();
    await expect(portalLogin(db, adminAuth, { body: { email: 'bad-email', password: 'p' } })).rejects.toThrow();
    expect(fakeSpy).toHaveBeenCalledTimes(0);
    expect(verifySpy).toHaveBeenCalledTimes(0);
  });

  it('비밀번호 129 코드포인트 -> 400', async () => {
    const verifySpy = vi.spyOn(pwModule, 'verifyPortalPassword');
    const { db, adminAuth } = buildMockEnv();
    const pw129 = 'a'.repeat(129);
    await expect(portalLogin(db, adminAuth, { body: { email: 'user@example.com', password: pw129 } })).rejects.toThrow();
    expect(verifySpy).toHaveBeenCalledTimes(0);
  });

  it('빠른 거절 시 scrypt 0회', async () => {
    const verifySpy = vi.spyOn(pwModule, 'verifyPortalPassword');
    const { db, adminAuth } = buildMockEnv({
      user: { ...baseUser, lock: { nd_locked_until: 999999 } },
    });
    await expect(portalLogin(db, adminAuth, {
      body: { email: 'user@example.com', password: 'Password123!' },
      clientIp: '1.2.3.4',
      nowMs: 1000,
    })).rejects.toThrow('여러 번 틀려');
    expect(verifySpy).toHaveBeenCalledTimes(0);
  });

  it('P-4b-1: Auth 이메일 다름 -> updateUser 1회 (트랜잭션 콜백 밖) & DENIED 기록 & 토큰 발급', async () => {
    vi.spyOn(pwModule, 'verifyPortalPassword').mockResolvedValue({ ok: true, needsRehash: false });
    const { db, adminAuth, logSpy, callOrder } = buildMockEnv({ authEmail: 'changed@example.com' });
    const res = await portalLogin(db, adminAuth, { body: { email: 'user@example.com', password: 'Password123!' } });

    expect(res.custom_token).toBe('token-3');
    expect(adminAuth.updateUser).toHaveBeenCalledTimes(1);
    expect(adminAuth.updateUser).toHaveBeenCalledWith('uid1', { email: 'user@example.com' });

    const txEndIdx = callOrder.indexOf('tx_end');
    const updateIdx = callOrder.indexOf('updateUser');
    expect(txEndIdx).toBeGreaterThan(-1);
    expect(updateIdx).toBeGreaterThan(txEndIdx);

    expect(logSpy).toHaveBeenCalledWith(db, 'COMP1', expect.objectContaining({ action: 'DENIED', ref_id: 'EMAIL_CHANGED' }), undefined);
    expect(logSpy).toHaveBeenCalledWith(db, 'COMP1', expect.objectContaining({ action: 'LOGIN' }), undefined);
  });

  it('회사 DELETED -> 403, 토큰 0', async () => {
    vi.spyOn(pwModule, 'verifyPortalPassword').mockResolvedValue({ ok: true, needsRehash: false });
    const { db, adminAuth } = buildMockEnv({ company: { status: 'DELETED' } });
    await expect(portalLogin(db, adminAuth, { body: { email: 'user@example.com', password: 'Password123!' } }))
      .rejects.toThrow('사용이 중지된 계정입니다');
    expect(adminAuth.createCustomToken).toHaveBeenCalledTimes(0);
  });

  it('커스텀 토큰 claims 가 {portal:true, sv} 정확히', async () => {
    vi.spyOn(pwModule, 'verifyPortalPassword').mockResolvedValue({ ok: true, needsRehash: false });
    const { db, adminAuth } = buildMockEnv({ user: { ...baseUser, session_version: 7 } });
    await portalLogin(db, adminAuth, { body: { email: 'user@example.com', password: 'Password123!' } });
    expect(adminAuth.createCustomToken).toHaveBeenCalledWith('uid1', { portal: true, sv: 7 });
  });
});
