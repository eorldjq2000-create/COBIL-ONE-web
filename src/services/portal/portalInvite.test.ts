import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { createPortalInvite } from './portalInvite';

describe('createPortalInvite service', () => {
  const cc = 'CC1';
  const clientId = 'CLI1';
  const validBody = { client_id: clientId, email: 'partner@test.com', name: '홍길동' };
  const authCaller = { uid: 'caller-1', company_code: cc };

  beforeEach(() => {
    process.env.PUBLIC_APP_URL = 'https://cobilone.cobil.kr';
    process.env.VERCEL_ENV = 'production';
  });

  function setupMock(opts: {
    clientExists?: boolean; authUser?: any; portalUser?: any; claim?: any;
    activeUsers?: any[]; pendingInvitesCount?: number; existingIdemp?: any; sameEmailInvites?: any[];
  }) {
    const writtenDocs: Record<string, any> = {};
    const updatedDocs: Record<string, any> = {};
    let getUserByEmailCalls = 0;

    const db = {
      collection: (col: string) => {
        if (col === 'Companies') {
          return {
            doc: () => ({
              get: async () => ({ exists: true, data: () => ({ company_name: '코빌회사' }) }),
              collection: (subCol: string) => {
                if (subCol === 'Clients') return { doc: () => ({ get: async () => ({ exists: opts.clientExists !== false, data: () => ({ company_code: cc, client_name: '파트너사', status: 'ACTIVE' }) }) }) };
                if (subCol === 'System_Idempotency_Logs') {
                  return { doc: (k: string) => ({ get: async () => ({ exists: !!opts.existingIdemp, data: () => opts.existingIdemp }), set: (d: any) => { writtenDocs[`idemp_${k}`] = d; } }) };
                }
                return {};
              },
            }),
          };
        }
        if (col === 'PortalUsers') {
          return {
            doc: () => ({ get: async () => ({ exists: !!opts.portalUser, data: () => opts.portalUser }) }),
            where: () => ({ where: () => ({ where: () => ({ where: () => ({ limit: () => ({ get: async () => ({ empty: !opts.activeUsers?.length, docs: (opts.activeUsers || []).map((u) => ({ data: () => u })) }) }) }) }) }) }),
          };
        }
        if (col === 'PortalEmailClaims') return { doc: () => ({ get: async () => ({ exists: !!opts.claim, data: () => opts.claim }) }) };
        if (col === 'PortalInvites') {
          return {
            doc: (id: string) => ({ set: (d: any) => { writtenDocs[`invite_${id}`] = d; } }),
            where: (f: string) => ({
              where: (f2: string) => {
                if (f2 === 'status') return { size: opts.pendingInvitesCount ?? 0 };
                if (f2 === 'email') return { where: () => ({ docs: (opts.sameEmailInvites || []).map((d) => ({ ref: { id: d.id, update: (up: any) => { updatedDocs[d.id] = up; } }, data: () => d })) }) };
                return { size: 0, docs: [] };
              },
            }),
          };
        }
        return {};
      },
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => (typeof ref.get === 'function' ? await ref.get() : { size: ref.size ?? 0, docs: ref.docs ?? [] }),
          set: (ref: any, data: any) => { if (ref?.set) ref.set(data); },
          update: (ref: any, data: any) => { if (ref?.update) ref.update(data); },
        };
        return await cb(tx);
      },
    } as any;

    const adminAuth = {
      getUserByEmail: vi.fn(async () => {
        getUserByEmailCalls++;
        if (!opts.authUser) { const err: any = new Error('not found'); err.code = 'auth/user-not-found'; throw err; }
        return opts.authUser;
      }),
    } as any;

    return { db, adminAuth, writtenDocs, updatedDocs, getCalls: () => getUserByEmailCalls };
  }

  it('⓪ PUBLIC_APP_URL 없음 → 500·쓰기 0·getUserByEmail 0회', async () => {
    delete process.env.PUBLIC_APP_URL;
    const { db, adminAuth, writtenDocs, getCalls } = setupMock({});
    await expect(createPortalInvite(db, authCaller, adminAuth, validBody, 'k1')).rejects.toMatchObject({ code: 'CONFIG_PUBLIC_APP_URL', status: 500 });
    expect(getCalls()).toBe(0);
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('내부 직원 Auth(portal claim 없음) → 409 EMAIL_NOT_ALLOWED·쓰기 0', async () => {
    const { db, adminAuth, writtenDocs } = setupMock({ authUser: { uid: 'staff1', customClaims: {} } });
    await expect(createPortalInvite(db, authCaller, adminAuth, validBody, 'k2')).rejects.toMatchObject({ code: 'EMAIL_NOT_ALLOWED', status: 409 });
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('다른 회사 포털 계정 및 BOUND 다른 회사 → 409 EMAIL_IN_OTHER_PORTAL', async () => {
    const m1 = setupMock({ authUser: { uid: 'p1', customClaims: { portal: true } }, portalUser: { company_code: 'OTHER_CC', client_id: clientId } });
    await expect(createPortalInvite(m1.db, authCaller, m1.adminAuth, validBody, 'k3')).rejects.toMatchObject({ code: 'EMAIL_IN_OTHER_PORTAL', status: 409 });

    const m2 = setupMock({ claim: { state: 'BOUND', company_code: 'OTHER_CC', client_id: clientId } });
    await expect(createPortalInvite(m2.db, authCaller, m2.adminAuth, validBody, 'k4')).rejects.toMatchObject({ code: 'EMAIL_IN_OTHER_PORTAL', status: 409 });
  });

  it('임시 예약(RESERVED/PENDING_EMAIL)만 있음 → 통과 / ACTIVE 409 / DISABLED 통과', async () => {
    const mRes = setupMock({ claim: { state: 'RESERVED', company_code: 'OTHER_CC', client_id: 'OTHER_CLI' } });
    const resRes = await createPortalInvite(mRes.db, authCaller, mRes.adminAuth, validBody, 'k-res');
    expect(resRes.invite_id).toBeDefined();

    const mAct = setupMock({ activeUsers: [{ status: 'ACTIVE' }] });
    await expect(createPortalInvite(mAct.db, authCaller, mAct.adminAuth, validBody, 'k-act')).rejects.toMatchObject({ code: 'ALREADY_ACTIVE', status: 409 });

    const mDis = setupMock({ authUser: { uid: 'p-dis', customClaims: { portal: true } }, portalUser: { company_code: cc, client_id: clientId, status: 'DISABLED' } });
    const resDis = await createPortalInvite(mDis.db, authCaller, mDis.adminAuth, validBody, 'k-dis');
    expect(resDis.invite_id).toBeDefined();
  });

  it('이전 PENDING REVOKED(REPLACED) 및 200개 초과 409 INVITE_QUOTA', async () => {
    const mRep = setupMock({ sameEmailInvites: [{ id: 'old-inv-1' }] });
    await createPortalInvite(mRep.db, authCaller, mRep.adminAuth, validBody, 'k-rep');
    expect(mRep.updatedDocs['old-inv-1']).toMatchObject({ status: 'REVOKED', revoked_reason: 'REPLACED' });

    const mQuota = setupMock({ pendingInvitesCount: 201 });
    await expect(createPortalInvite(mQuota.db, authCaller, mQuota.adminAuth, validBody, 'k-q')).rejects.toMatchObject({ code: 'INVITE_QUOTA', status: 409 });
  });

  it('멱등: 같은 키 재요청(토큰/코드 제외 응답·추가 쓰기 0) vs 다른 본문 409', async () => {
    const savedMeta = { invite_id: 'saved-id', expires_at: 12345, mail: { subject: '제목', body: '본문' } };
    const reqHash = crypto.createHash('sha256').update(JSON.stringify(validBody)).digest('hex');

    const mIdemp = setupMock({ existingIdemp: { request_hash: reqHash, saved_response: savedMeta } });
    const resReplay = await createPortalInvite(mIdemp.db, authCaller, mIdemp.adminAuth, validBody, 'k-idemp');
    expect(resReplay.invite_id).toBe('saved-id');
    expect((resReplay as any).link).toBeUndefined();
    expect((resReplay as any).code).toBeUndefined();
    expect(Object.keys(mIdemp.writtenDocs).length).toBe(0);

    const mDiff = setupMock({ existingIdemp: { request_hash: 'diff_hash', saved_response: savedMeta } });
    await expect(createPortalInvite(mDiff.db, authCaller, mDiff.adminAuth, validBody, 'k-diff')).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
  });

  it('mail.body에 6자리 코드 없고, 문서ID=sha256(token)이며 토큰 원문 미저장', async () => {
    const { db, adminAuth, writtenDocs } = setupMock({});
    const res = await createPortalInvite(db, authCaller, adminAuth, validBody, 'k-sec');

    expect(res.code).toMatch(/^\d{6}$/);
    expect(res.mail.body).not.toContain(res.code!);
    expect(res.mail.body).toContain('확인 코드는 담당자가 전화·문자로 따로 알려 드립니다');

    const token = res.link!.split('#t=')[1];
    const expectedId = crypto.createHash('sha256').update(token).digest('hex');
    expect(res.invite_id).toBe(expectedId);
    expect(writtenDocs[`invite_${expectedId}`]).toBeDefined();
    expect(JSON.stringify(writtenDocs[`invite_${expectedId}`])).not.toContain(token);
  });
});
