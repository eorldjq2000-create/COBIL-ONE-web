import { describe, it, expect, vi } from 'vitest';
import { disablePortalUser } from './portalUserDisable';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

describe('portalUserDisable service', () => {
  const cc = 'CC1';
  const authCaller = { uid: 'caller-1', company_code: cc };

  function setupMock(opts: {
    portalUser?: any; devicesExist?: boolean; authFail?: boolean;
  }) {
    const writtenDocs: Record<string, any> = {};
    const updatedDocs: Record<string, any> = {};
    const deletedDocs: Record<string, any> = {};

    const db = {
      collection: (col: string) => {
        if (col === 'PortalUsers') {
          return {
            doc: (uid: string) => ({
              get: async () => ({ exists: opts.portalUser !== null, data: () => opts.portalUser || { company_code: cc, status: 'ACTIVE', session_version: 3 } }),
              collection: (subCol: string) => {
                if (subCol === 'Private') {
                  return {
                    doc: (subDoc: string) => ({
                      get: async () => ({ exists: opts.devicesExist !== false, data: () => ({ devices: [{ h: 'dev1' }] }) }),
                      delete: () => { deletedDocs[`${uid}_${subDoc}`] = true; },
                    }),
                  };
                }
                return {};
              },
              update: (d: any) => { updatedDocs[uid] = d; },
            }),
          };
        }
        return {};
      },
      runTransaction: async (cb: any) => {
        const underlyingTx = {
          get: async (ref: any) => (typeof ref?.get === 'function' ? await ref.get() : { exists: true, data: () => ({}) }),
          update: (ref: any, data: any) => { if (ref?.update) ref.update(data); else updatedDocs['user'] = data; },
          delete: (ref: any) => { if (ref?.delete) ref.delete(); else deletedDocs['devices'] = true; },
        };
        return await cb(createStrictTx(underlyingTx));
      },
    } as any;

    const adminAuth = {
      updateUser: vi.fn(async () => {
        if (opts.authFail) throw new Error('Firebase Auth connection error');
        return {};
      }),
      revokeRefreshTokens: vi.fn(async () => {
        if (opts.authFail) throw new Error('Firebase Auth connection error');
        return {};
      }),
    } as any;

    return { db, adminAuth, updatedDocs, deletedDocs };
  }

  it('엄격 tx 쓰기 순서 준수, devices 삭제, session_version+1, Auth 호출', async () => {
    const { db, adminAuth, updatedDocs, deletedDocs } = setupMock({
      portalUser: { company_code: cc, status: 'ACTIVE', session_version: 3 },
    });

    const res = await disablePortalUser(db, adminAuth, authCaller, 'user-1', { reason: '퇴사' });
    expect(res.success).toBe(true);
    expect(res.status).toBe('DISABLED');

    // devices 삭제 검증
    expect(deletedDocs['user-1_devices']).toBe(true);
    // session_version+1 검증
    expect(updatedDocs['user-1']).toMatchObject({
      status: 'DISABLED',
      session_version: 4,
      disabled_reason: '퇴사',
      disabled_by: authCaller.uid,
    });

    // Auth 호출 검증
    expect(adminAuth.updateUser).toHaveBeenCalledWith('user-1', { disabled: true });
    expect(adminAuth.revokeRefreshTokens).toHaveBeenCalledWith('user-1');
  });

  it('이미 DISABLED → 쓰기 0, Auth 호출 0회', async () => {
    const { db, adminAuth, updatedDocs, deletedDocs } = setupMock({
      portalUser: { company_code: cc, status: 'DISABLED', session_version: 4 },
    });

    const res = await disablePortalUser(db, adminAuth, authCaller, 'user-dis', { reason: '이미 차단' });
    expect(res.success).toBe(true);
    expect(res.alreadyDisabled).toBe(true);

    expect(Object.keys(updatedDocs).length).toBe(0);
    expect(Object.keys(deletedDocs).length).toBe(0);
    expect(adminAuth.updateUser).not.toHaveBeenCalled();
    expect(adminAuth.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('Auth 실패 시 throw (삼키지 않음) — 단 DB 상태는 DISABLED로 커밋 완료', async () => {
    const { db, adminAuth, updatedDocs } = setupMock({
      portalUser: { company_code: cc, status: 'ACTIVE', session_version: 1 },
      authFail: true,
    });

    await expect(
      disablePortalUser(db, adminAuth, authCaller, 'user-fail', { reason: '탈취 의심' })
    ).rejects.toThrow('Firebase Auth connection error');

    // DB 상태는 이미 DISABLED로 갱신되어 포털 접근은 차단됨
    expect(updatedDocs['user-fail']).toMatchObject({
      status: 'DISABLED',
      session_version: 2,
    });
  });

  it('미존재 및 타사 계정 → 404 NOT_FOUND', async () => {
    const mNotFound = setupMock({ portalUser: null });
    await expect(
      disablePortalUser(mNotFound.db, mNotFound.adminAuth, authCaller, 'user-none', { reason: '사유' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });

    const mOtherCo = setupMock({
      portalUser: { company_code: 'OTHER_CC', status: 'ACTIVE' },
    });
    await expect(
      disablePortalUser(mOtherCo.db, mOtherCo.adminAuth, authCaller, 'user-other', { reason: '사유' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});
