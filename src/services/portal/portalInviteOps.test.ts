import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resendInvite, createResetLink, revokeInvite } from './portalInviteOps';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

describe('portalInviteOps service', () => {
  const cc = 'CC1';
  const clientId = 'CLI1';
  const authCaller = { uid: 'caller-1', company_code: cc };

  beforeEach(() => {
    process.env.PUBLIC_APP_URL = 'https://cobilone.cobil.kr';
    process.env.VERCEL_ENV = 'production';
  });

  function setupMock(opts: {
    invite?: any; portalUser?: any; client?: any; existingIdemp?: any; sameEmailInvites?: any[];
  }) {
    const writtenDocs: Record<string, any> = {};
    const updatedDocs: Record<string, any> = {};

    const db = {
      collection: (col: string) => {
        if (col === 'Companies') {
          return {
            doc: () => ({
              get: async () => ({ exists: true, data: () => ({ company_name: '코빌회사' }) }),
              collection: (subCol: string) => {
                if (subCol === 'Clients') {
                  return { doc: () => ({ get: async () => ({ exists: opts.client !== null, data: () => opts.client || { company_code: cc, client_name: '고객사', status: 'ACTIVE' } }) }) };
                }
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
            doc: (uid: string) => ({ get: async () => ({ exists: !!opts.portalUser, data: () => opts.portalUser }) }),
          };
        }
        if (col === 'PortalInvites') {
          return {
            doc: (id: string) => ({
              get: async () => ({ exists: opts.invite !== null, data: () => opts.invite || { company_code: cc, client_id: clientId, client_name: '고객사', email: 'p@test.com', name: '홍', status: 'PENDING', expires_at: 1000 } }),
              set: (d: any) => { writtenDocs[`invite_${id}`] = d; },
            }),
            where: () => ({
              where: () => ({
                where: () => ({ docs: (opts.sameEmailInvites || []).map((d) => ({ ref: { id: d.id, update: (up: any) => { updatedDocs[d.id] = up; } }, data: () => d })) }),
              }),
            }),
          };
        }
        return {};
      },
      runTransaction: async (cb: any) => {
        const underlyingTx = {
          get: async (ref: any) => (typeof ref?.get === 'function' ? await ref.get() : { size: ref?.size ?? 0, docs: ref?.docs ?? [] }),
          set: (ref: any, data: any) => { if (ref?.set) ref.set(data); },
          update: (ref: any, data: any) => { if (ref?.update) ref.update(data); else updatedDocs[ref?.id || 'doc'] = data; },
        };
        return await cb(createStrictTx(underlyingTx));
      },
    } as any;

    return { db, writtenDocs, updatedDocs };
  }

  it('재발송: 새 토큰·새 코드, 이전 상태 REVOKED(RESENT)', async () => {
    const { db, writtenDocs, updatedDocs } = setupMock({});
    const res = await resendInvite(db, authCaller, 'inv-old', 'k-resend-1');

    expect(res.code).toMatch(/^\d{6}$/);
    expect(res.link).toContain('#t=');
    expect(updatedDocs['doc']).toMatchObject({ status: 'REVOKED', revoked_reason: 'RESENT' });
    expect(writtenDocs[`invite_${res.invite_id}`]).toMatchObject({ status: 'PENDING' });
  });

  it('재발송: USED/REVOKED 상태 → 409 INVITE_NOT_PENDING', async () => {
    const mUsed = setupMock({ invite: { company_code: cc, status: 'USED' } });
    await expect(resendInvite(mUsed.db, authCaller, 'inv-used', 'k1')).rejects.toMatchObject({ code: 'INVITE_NOT_PENDING', status: 409 });

    const mRev = setupMock({ invite: { company_code: cc, status: 'REVOKED' } });
    await expect(resendInvite(mRev.db, authCaller, 'inv-rev', 'k2')).rejects.toMatchObject({ code: 'INVITE_NOT_PENDING', status: 409 });
  });

  it('재발송: 만료 및 쉬는 시간 중이어도 PENDING이면 200 허용', async () => {
    const expiredInvite = { company_code: cc, client_id: clientId, client_name: '고객', email: 'p@test.com', name: '홍', status: 'PENDING', expires_at: Date.now() - 10000, cooling_until: Date.now() + 50000 };
    const { db } = setupMock({ invite: expiredInvite });
    const res = await resendInvite(db, authCaller, 'inv-exp', 'k-exp');
    expect(res.invite_id).toBeDefined();
  });

  it('P-5-1 재설정 링크: ACTIVE 200 / PENDING_EMAIL(RESET) 200 / DISABLED 409 USE_REINVITE', async () => {
    const mAct = setupMock({ portalUser: { company_code: cc, client_id: clientId, email: 'p@test.com', name: '홍', status: 'ACTIVE' } });
    const resAct = await createResetLink(mAct.db, authCaller, 'user-act', 'k-act');
    expect(resAct.invite_id).toBeDefined();

    const mReset = setupMock({ portalUser: { company_code: cc, client_id: clientId, email: 'p@test.com', name: '홍', status: 'PENDING_EMAIL', pending_reason: 'RESET' } });
    const resReset = await createResetLink(mReset.db, authCaller, 'user-reset', 'k-reset');
    expect(resReset.invite_id).toBeDefined();

    const mDis = setupMock({ portalUser: { company_code: cc, client_id: clientId, email: 'p@test.com', name: '홍', status: 'DISABLED' } });
    await expect(createResetLink(mDis.db, authCaller, 'user-dis', 'k-dis')).rejects.toMatchObject({ code: 'USE_REINVITE', status: 409 });
  });

  it('P-5-1 재설정 링크: 연속 3회 요청 모두 200 성공 (횟수 제한 없음)', async () => {
    const { db } = setupMock({ portalUser: { company_code: cc, client_id: clientId, email: 'p@test.com', name: '홍', status: 'ACTIVE' } });
    for (let i = 1; i <= 3; i++) {
      const res = await createResetLink(db, authCaller, 'user-repeat', `k-repeat-${i}`);
      expect(res.invite_id).toBeDefined();
    }
  });

  it('직원 Users uid (PortalUsers 미존재) → 404 NOT_FOUND', async () => {
    const { db } = setupMock({ portalUser: null });
    await expect(createResetLink(db, authCaller, 'staff-uid-1', 'k-staff')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });

  it('멱등 로그 JSON 검사: 토큰 원문, 확인 코드, #t= 0회 노출', async () => {
    const { db, writtenDocs } = setupMock({ portalUser: { company_code: cc, client_id: clientId, email: 'p@test.com', name: '홍', status: 'ACTIVE' } });
    const res = await createResetLink(db, authCaller, 'user-idemp', 'k-idemp-check');

    const idempDoc = writtenDocs['idemp_k-idemp-check'];
    expect(idempDoc).toBeDefined();
    const idempJson = JSON.stringify(idempDoc);
    expect(idempJson).not.toContain(res.code!);
    expect(idempJson).not.toContain('#t=');
    const token = res.link!.split('#t=')[1];
    expect(idempJson).not.toContain(token);
  });

  it('초대 취소 revokeInvite: REVOKED(MANUAL) 처리 및 이미 USED면 409', async () => {
    const { db, updatedDocs } = setupMock({ invite: { company_code: cc, status: 'PENDING' } });
    const res = await revokeInvite(db, authCaller, 'inv-revoke', 'k-rev');
    expect(res.status).toBe('REVOKED');
    expect(updatedDocs['doc']).toMatchObject({ status: 'REVOKED', revoked_reason: 'MANUAL' });

    const mUsed = setupMock({ invite: { company_code: cc, status: 'USED' } });
    await expect(revokeInvite(mUsed.db, authCaller, 'inv-used', 'k-rev-used')).rejects.toMatchObject({ code: 'INVITE_ALREADY_USED', status: 409 });
  });
});
