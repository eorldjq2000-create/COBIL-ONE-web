import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { createPortalInvite } from './portalInvite';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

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
        const underlyingTx = {
          get: async (ref: any) => (typeof ref?.get === 'function' ? await ref.get() : { size: ref?.size ?? 0, docs: ref?.docs ?? [] }),
          set: (ref: any, data: any) => { if (ref?.set) ref.set(data); },
          update: (ref: any, data: any) => { if (ref?.update) ref.update(data); },
        };
        return await cb(createStrictTx(underlyingTx));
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

  it('이전 PENDING REVOKED(REPLACED) 및 200개째 409 INVITE_QUOTA (한도 경계)', async () => {
    const mRep = setupMock({ sameEmailInvites: [{ id: 'old-inv-1' }] });
    await createPortalInvite(mRep.db, authCaller, mRep.adminAuth, validBody, 'k-rep');
    expect(mRep.updatedDocs['old-inv-1']).toMatchObject({ status: 'REVOKED', revoked_reason: 'REPLACED' });

    const mPass199 = setupMock({ pendingInvitesCount: 199 });
    const res199 = await createPortalInvite(mPass199.db, authCaller, mPass199.adminAuth, validBody, 'k-199');
    expect(res199.invite_id).toBeDefined();

    const mQuota200 = setupMock({ pendingInvitesCount: 200 });
    await expect(createPortalInvite(mQuota200.db, authCaller, mQuota200.adminAuth, validBody, 'k-200')).rejects.toMatchObject({ code: 'INVITE_QUOTA', status: 409 });

    const mQuota201 = setupMock({ pendingInvitesCount: 201 });
    await expect(createPortalInvite(mQuota201.db, authCaller, mQuota201.adminAuth, validBody, 'k-201')).rejects.toMatchObject({ code: 'INVITE_QUOTA', status: 409 });
  });

  it('멱등: 같은 키 재요청(토큰/코드 제외 응답·추가 쓰기 0) vs 다른 본문 409', async () => {
    const savedMeta = { invite_id: 'saved-id', expires_at: 12345, mail: { subject: '제목' }, reissue_required: true };
    const reqHash = crypto.createHash('sha256').update(JSON.stringify(validBody)).digest('hex');

    const mIdemp = setupMock({ existingIdemp: { request_hash: reqHash, saved_response: savedMeta } });
    const resReplay = await createPortalInvite(mIdemp.db, authCaller, mIdemp.adminAuth, validBody, 'k-idemp');
    expect(resReplay.invite_id).toBe('saved-id');
    expect(resReplay.reissue_required).toBe(true);
    expect(resReplay.link).toBeUndefined();
    expect(resReplay.code).toBeUndefined();
    expect(resReplay.mail.body).toBeUndefined();
    expect(Object.keys(mIdemp.writtenDocs).length).toBe(0);

    const mDiff = setupMock({ existingIdemp: { request_hash: 'diff_hash', saved_response: savedMeta } });
    await expect(createPortalInvite(mDiff.db, authCaller, mDiff.adminAuth, validBody, 'k-diff')).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 409 });
  });

  it('mail.body에 6자리 코드 없고, 문서ID=sha256(token)이며 토큰 원문 미저장 + 멱등로그 토큰/코드/#t= 없음', async () => {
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

    const idempDoc = writtenDocs['idemp_k-sec'];
    expect(idempDoc).toBeDefined();
    const idempJson = JSON.stringify(idempDoc);
    expect(idempJson).not.toContain(token);
    expect(idempJson).not.toContain(res.code!);
    expect(idempJson).not.toContain('#t=');
    expect(idempDoc.saved_response.mail.body).toBeUndefined();
    expect(idempDoc.saved_response.reissue_required).toBe(true);
  });

  it('엄격 트랜잭션 목 동작 확인: 쓰기 뒤 읽기 시 에러 발생', async () => {
    const { db } = setupMock({});
    await expect(
      db.runTransaction(async (tx: any) => {
        tx.set({ set: () => {} }, { a: 1 });
        await tx.get({ get: async () => ({}) });
      })
    ).rejects.toThrow('reads before writes');
  });
});
