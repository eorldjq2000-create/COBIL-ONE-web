import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(), getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(), checkViewPermission: vi.fn(),
  updateUser: vi.fn(), revokeRefreshTokens: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminApp: () => ({}), adminApp: {}, isDummyAdmin: false }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ updateUser: mocks.updateUser, revokeRefreshTokens: mocks.revokeRefreshTokens }) }));
vi.mock('@/lib/mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  fetchPermissionContext: vi.fn(async () => ({ userData: {}, deptAllowedModules: null, matrix: null, isLegacyFallback: false })),
}));

import { POST as resendPost } from '../portal-invites/[inviteId]/resend/route';
import { POST as revokePost } from '../portal-invites/[inviteId]/revoke/route';
import { POST as resetLinkPost } from './[uid]/reset-link/route';
import { POST as disablePost } from './[uid]/disable/route';
import { PUT as settingsPut } from '../portal-settings/route';
import { GET as accessLogsGet } from '../portal-access-logs/route';

describe('Sales Portal Management Isolation (§9-A A-2 F3~F8 행) - src/app/api/sales/portal-invites/[inviteId]/resend, src/app/api/sales/portal-invites/[inviteId]/revoke, src/app/api/sales/portal-users/[uid]/reset-link, src/app/api/sales/portal-users/[uid]/disable, src/app/api/sales/portal-settings, src/app/api/sales/portal-access-logs', () => {
  const cc = 'CC_ISOLATION';
  let writtenDocs: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-proj';
    process.env.PUBLIC_APP_URL = 'https://cobilone.cobil.kr';
    process.env.VERCEL_ENV = 'production';
    writtenDocs = {};
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Users') {
          return {
            doc: (uid: string) => ({
              get: async () => ({
                exists: true,
                data: () => ({ uid, company_code: cc, role: uid.includes('master') ? 'master' : 'staff', mfa_enabled: true, moduleAccess: ['sales', 'scm'] }),
              }),
            }),
          };
        }
        if (col === 'Companies') {
          return {
            doc: (docCc: string) => ({
              get: async () => ({
                exists: true,
                data: () => ({ company_name: '격리회사', subscriptionStatus: 'ACTIVE', subscription_end_date: Date.now() + 86400000, activeModules: { sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } }, seat_modules: ['sales', 'scm'] }),
              }),
              set: (d: any) => { writtenDocs[`comp_${docCc}`] = d; },
              collection: (subCol: string) => {
                if (subCol === 'Clients') {
                  return { doc: (id: string) => ({ get: async () => ({ exists: id === 'CLI_SAME', data: () => ({ company_code: cc, status: 'ACTIVE' }) }) }) };
                }
                if (subCol === 'System_Idempotency_Logs') {
                  return { doc: (k: string) => ({ get: async () => ({ exists: false }), set: (d: any) => { writtenDocs[`idemp_${k}`] = d; } }) };
                }
                if (subCol === 'PortalAccessLogs') {
                  return {
                    doc: (id: string) => ({ get: async () => ({ exists: id === 'LOG_SAME' && docCc === cc, data: () => ({ client_id: 'CLI_SAME', ip: '211.36.12.34' }) }) }),
                    where: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [{ id: 'l1', data: () => ({ client_id: 'CLI_SAME', ip: '211.36.12.34' }) }] }), startAfter: () => ({ get: async () => ({ docs: [] }) }) }) }) }),
                  };
                }
                return {};
              },
            }),
          };
        }
        if (col === 'PortalUsers') {
          return {
            doc: (uid: string) => ({
              get: async () => {
                if (uid === 'PU_SAME') return { exists: true, data: () => ({ company_code: cc, client_id: 'CLI_SAME', status: 'ACTIVE', session_version: 1 }) };
                if (uid === 'PU_OTHER_CO') return { exists: true, data: () => ({ company_code: 'OTHER_CC', client_id: 'CLI_OTHER', status: 'ACTIVE' }) };
                return { exists: false };
              },
              collection: () => ({ doc: () => ({ get: async () => ({ exists: true }), delete: () => { writtenDocs['devices_del'] = true; } }) }),
              update: (d: any) => { writtenDocs[`user_${uid}`] = d; },
            }),
          };
        }
        if (col === 'PortalInvites') {
          return {
            doc: (id: string) => ({
              get: async () => {
                if (id === 'INV_SAME') return { exists: true, data: () => ({ company_code: cc, client_id: 'CLI_SAME', status: 'PENDING', email: 'p@test.com' }) };
                if (id === 'INV_OTHER_CO') return { exists: true, data: () => ({ company_code: 'OTHER_CC', status: 'PENDING' }) };
                return { exists: false };
              },
              set: (d: any) => { writtenDocs[`inv_${id}`] = d; },
              update: (d: any) => { writtenDocs[`inv_up_${id}`] = d; },
            }),
            where: () => ({ where: () => ({ where: () => ({ docs: [] }) }) }),
          };
        }
        return {};
      },
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => (typeof ref?.get === 'function' ? await ref.get() : { exists: false, data: () => ({}) }),
          set: (ref: any, data: any) => { if (ref?.set) ref.set(data); },
          update: (ref: any, data: any) => { if (ref?.update) ref.update(data); },
          delete: (ref: any) => { if (ref?.delete) ref.delete(); },
        };
        return await cb(tx);
      },
    });
  });

  const mkPost = (url: string, body?: any, token: string = 'token-master') =>
    new NextRequest(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': 'k-iso' }, body: body ? JSON.stringify(body) : undefined });

  it('포털 토큰 → 전부 403 PORTAL_ACCOUNT', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'portal-u', portal: true });
    expect((await resendPost(mkPost('http://localhost/api', null, 'tok'), { params: Promise.resolve({ inviteId: 'INV_SAME' }) })).status).toBe(403);
    expect((await revokePost(mkPost('http://localhost/api', null, 'tok'), { params: Promise.resolve({ inviteId: 'INV_SAME' }) })).status).toBe(403);
    expect((await resetLinkPost(mkPost('http://localhost/api', null, 'tok'), { params: Promise.resolve({ uid: 'PU_SAME' }) })).status).toBe(403);
    expect((await disablePost(mkPost('http://localhost/api', { reason: '사유' }, 'tok'), { params: Promise.resolve({ uid: 'PU_SAME' }) })).status).toBe(403);
    expect((await settingsPut(new NextRequest('http://localhost/api', { method: 'PUT', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' }, body: JSON.stringify({ show_ledger: true }) }))).status).toBe(403);
    expect((await accessLogsGet(new NextRequest('http://localhost/api?client_id=CLI_SAME', { headers: { authorization: 'Bearer tok' } }))).status).toBe(403);
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('권한 없는 직원 → 전부 403 PORTAL_ADMIN_FORBIDDEN·쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-no-perm', email: 's@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(false);
    expect((await resendPost(mkPost('http://localhost/api'), { params: Promise.resolve({ inviteId: 'INV_SAME' }) })).status).toBe(403);
    expect((await revokePost(mkPost('http://localhost/api'), { params: Promise.resolve({ inviteId: 'INV_SAME' }) })).status).toBe(403);
    expect((await resetLinkPost(mkPost('http://localhost/api'), { params: Promise.resolve({ uid: 'PU_SAME' }) })).status).toBe(403);
    expect((await disablePost(mkPost('http://localhost/api', { reason: '사유' }), { params: Promise.resolve({ uid: 'PU_SAME' }) })).status).toBe(403);
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('portal-settings: 영업 권한자 403 / 본문 company_code 400', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-sales', email: 'sales@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    const staffRes = await settingsPut(new NextRequest('http://localhost/api', { method: 'PUT', headers: { authorization: 'Bearer token-staff', 'content-type': 'application/json' }, body: JSON.stringify({ show_ledger: true }) }));
    expect(staffRes.status).toBe(403);

    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u', email: 'm@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    const ccRes = await settingsPut(new NextRequest('http://localhost/api', { method: 'PUT', headers: { authorization: 'Bearer token-master', 'content-type': 'application/json' }, body: JSON.stringify({ show_ledger: true, company_code: 'C2' }) }));
    expect(ccRes.status).toBe(400);
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('다른 회사 대상 및 없는 ID → 404 NOT_FOUND, 쓰기 0, Auth 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u', email: 'm@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    for (const target of ['INV_OTHER_CO', 'INV_NON_EXIST']) {
      expect((await resendPost(mkPost('http://localhost/api'), { params: Promise.resolve({ inviteId: target }) })).status).toBe(404);
      expect((await revokePost(mkPost('http://localhost/api'), { params: Promise.resolve({ inviteId: target }) })).status).toBe(404);
    }
    for (const target of ['PU_OTHER_CO', 'PU_NON_EXIST']) {
      expect((await resetLinkPost(mkPost('http://localhost/api'), { params: Promise.resolve({ uid: target }) })).status).toBe(404);
      expect((await disablePost(mkPost('http://localhost/api', { reason: '사유' }), { params: Promise.resolve({ uid: target }) })).status).toBe(404);
    }
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('직원 Users uid (PortalUsers 미존재) → 404 NOT_FOUND 동일', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u', email: 'm@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    expect((await resetLinkPost(mkPost('http://localhost/api'), { params: Promise.resolve({ uid: 'staff-employee-uid' }) })).status).toBe(404);
    expect((await disablePost(mkPost('http://localhost/api', { reason: '사유' }), { params: Promise.resolve({ uid: 'staff-employee-uid' }) })).status).toBe(404);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('portal-access-logs: 영업 권한자 403 / C2 기록 ID 커서 400', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-sales', email: 'sales@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    const staffRes = await accessLogsGet(new NextRequest('http://localhost/api?client_id=CLI_SAME', { headers: { authorization: 'Bearer token-staff' } }));
    expect(staffRes.status).toBe(403);

    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u', email: 'm@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    const c2CursorRes = await accessLogsGet(new NextRequest('http://localhost/api?client_id=CLI_SAME&cursor=LOG_C2_RECORD', { headers: { authorization: 'Bearer token-master' } }));
    expect(c2CursorRes.status).toBe(400);
    expect((await c2CursorRes.json()).code).toBe('INVALID_CURSOR');
  });
});
