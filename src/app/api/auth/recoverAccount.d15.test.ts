import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'worm-rec-1' }),
  sendNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: mocks.sendNotification },
}));

import { POST } from './recover-account/route';

describe('D-15 P3 recoverAccount tests (#48, #49)', () => {
  const newUid = 'new-uid-1';
  const email = 'test@cobil.kr';
  const company_code = 'COMP_X';
  let userSetMock: any;
  let oldDocDeleteMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    userSetMock = vi.fn().mockResolvedValue(true);
    oldDocDeleteMock = vi.fn().mockResolvedValue(true);
  });

  function setupEnv(targetDocs: any[] = [], masterDocs: any[] = [{ id: 'master-1', data: () => ({ role: 'master' }) }]) {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: newUid,
      userData: { email, role: 'user', permission_level: 1 },
    });
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: newUid,
      email,
      email_verified: true,
    });

    const userDocRef = {
      set: userSetMock,
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ email, role: 'staff', permission_level: 10 }),
      }),
    };

    const allDocs = [
      { id: newUid, data: () => ({ email, role: 'user' }), ref: userDocRef },
      ...targetDocs,
    ];

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Admins') return { doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
        if (col === 'Companies') return { doc: () => ({ update: vi.fn().mockResolvedValue(true) }) };
        if (col === 'Users') {
          return {
            doc: (id: string) => (id === newUid ? userDocRef : { delete: oldDocDeleteMock }),
            where: (field: string, op: string, val: any) => {
              if (field === 'email') {
                return { get: vi.fn().mockResolvedValue({ docs: allDocs }) };
              }
              if (field === 'company_code') {
                return {
                  where: (f2: string, op2: string, val2: any) => ({
                    get: vi.fn().mockResolvedValue({ docs: masterDocs }),
                  }),
                };
              }
              return { get: vi.fn().mockResolvedValue({ docs: [] }) };
            },
          };
        }
        return {};
      },
    });
  }

  const makeReq = () =>
    new NextRequest('http://localhost:3000/api/auth/recover-account', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ isMobile: false, lang: 'ko' }),
    });

  it('#48 staff 계정 승계 시 WORM 1회 (키 목록만 포함) 및 master 알림 1회', async () => {
    const oldUid = 'old-staff-uid';
    const oldData = {
      email,
      role: 'staff',
      rank: '대리',
      permission_level: 10,
      company_code: company_code,
      custom_permissions: { canViewSales: true, canWriteSales: false },
    };
    const oldDoc = {
      id: oldUid,
      data: () => oldData,
      ref: { delete: oldDocDeleteMock },
    };

    setupEnv([oldDoc]);
    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isRecovered).toBe(true);

    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    const wormPayload = mocks.logWORMEvent.mock.calls[0][0];
    expect(wormPayload.targetModule).toBe('ACCOUNT_RECOVERY');
    expect(wormPayload.actionType).toBe('UPDATE');
    expect(wormPayload.company_code).toBe(company_code);
    expect(wormPayload.operator_uid).toBe(newUid);
    expect(wormPayload.targetId).toBe(newUid);
    expect(wormPayload.reason).toBe('동일 인증 이메일 계정 승계');
    expect(wormPayload.changesBefore.uid).toBe(oldUid);
    expect(wormPayload.changesBefore.role).toBe('staff');
    expect(wormPayload.changesBefore.rank).toBe('대리');
    expect(wormPayload.changesBefore.custom_permissions).toEqual(['canViewSales', 'canWriteSales']);
    expect(wormPayload.changesAfter).toEqual({ uid: newUid });

    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    const [notifCc, notifPayload] = mocks.sendNotification.mock.calls[0];
    expect(notifCc).toBe(company_code);
    expect(notifPayload.title).toBe('계정 복구 승계');
    expect(notifPayload.message).toContain('te***@cobil.kr');
    expect(notifPayload.recipients).toEqual(['master-1']);
  });

  it('#49 승계 대상 없을 때 WORM 0회 및 알림 0회', async () => {
    setupEnv([]);
    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isRecovered).toBe(false);

    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it('WORM throw 발생해도 응답 200 정상 및 계정 승계 쓰기 유지', async () => {
    mocks.logWORMEvent.mockRejectedValueOnce(new Error('WORM DB unavailable'));
    const oldUid = 'old-staff-uid';
    const oldData = {
      email,
      role: 'staff',
      rank: '사원',
      company_code: company_code,
    };
    setupEnv([{ id: oldUid, data: () => oldData, ref: { delete: oldDocDeleteMock } }]);

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isRecovered).toBe(true);
    expect(userSetMock).toHaveBeenCalledWith(
      expect.objectContaining({ migrated_from_uid: oldUid })
    );
  });

  it('승계 대상이 master 본인일 때 알림 recipients에 본인 제외', async () => {
    const oldUid = 'old-master-uid';
    const oldData = {
      email,
      role: 'master',
      rank: '대표',
      company_code: company_code,
    };
    const masterDocs = [
      { id: oldUid, data: () => ({ role: 'master' }) },
      { id: newUid, data: () => ({ role: 'master' }) },
      { id: 'co-master-2', data: () => ({ role: 'master' }) },
    ];
    setupEnv([{ id: oldUid, data: () => oldData, ref: { delete: oldDocDeleteMock } }], masterDocs);

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    const notifPayload = mocks.sendNotification.mock.calls[0][1];
    expect(notifPayload.recipients).toEqual(['co-master-2']);
    expect(notifPayload.recipients).not.toContain(newUid);
    expect(notifPayload.recipients).not.toContain(oldUid);
  });
});
