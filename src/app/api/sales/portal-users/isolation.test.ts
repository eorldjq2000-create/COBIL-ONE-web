import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  getUserByEmail: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminApp: () => ({}), adminApp: {}, isDummyAdmin: false }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUserByEmail: mocks.getUserByEmail }) }));
vi.mock('@/lib/mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  fetchPermissionContext: vi.fn(async () => ({ userData: {}, deptAllowedModules: null, matrix: null, isLegacyFallback: false })),
}));

import { GET } from './route';
import { POST as invitePost } from './invite/route';

describe('Sales Portal Users & Invite Isolation (§9-A A-2 F1·F2 행)', () => {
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
            doc: () => ({
              get: async () => ({
                exists: true,
                data: () => ({ company_name: '격리사', portal_settings: { show_ledger: true }, subscriptionStatus: 'ACTIVE', subscription_end_date: Date.now() + 86400000 * 30, activeModules: { sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } }, seat_modules: ['sales', 'scm'] }),
              }),
              collection: (subCol: string) => {
                if (subCol === 'Clients') {
                  return {
                    doc: (id: string) => ({
                      get: async () => {
                        if (id === 'CLI_SAME') return { exists: true, data: () => ({ company_code: cc, client_name: '동일회사', status: 'ACTIVE' }) };
                        if (id === 'CLI_OTHER_CO') return { exists: true, data: () => ({ company_code: 'OTHER_CC', client_name: '타사', status: 'ACTIVE' }) };
                        return { exists: false };
                      },
                    }),
                  };
                }
                if (subCol === 'System_Idempotency_Logs') {
                  return { doc: (k: string) => ({ get: async () => ({ exists: false }), set: (d: any) => { writtenDocs[`idemp_${k}`] = d; } }) };
                }
                if (subCol === 'SalesOrders' || subCol === 'clientReceivables') {
                  return { where: vi.fn().mockReturnThis(), count: () => ({ get: async () => ({ data: () => ({ count: 0 }) }) }) };
                }
                if (subCol === 'TaxInvoices') {
                  return { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: async () => ({ docs: [] }) };
                }
                return {};
              },
            }),
          };
        }
        if (col === 'PortalUsers') {
          const puQ: any = { empty: true, docs: [], get: async () => ({ empty: true, docs: [] }), where: () => puQ, limit: () => puQ };
          return { doc: () => ({ get: async () => ({ exists: false }) }), where: () => puQ, limit: () => puQ, get: async () => ({ empty: true, docs: [] }) };
        }
        if (col === 'PortalEmailClaims') return { doc: () => ({ get: async () => ({ exists: false }) }) };
        if (col === 'PortalInvites') {
          const invQ: any = { size: 0, docs: [], get: async () => ({ size: 0, docs: [] }), where: () => invQ };
          return { doc: (id: string) => ({ set: (d: any) => { writtenDocs[`invite_${id}`] = d; } }), where: () => invQ };
        }
        return {};
      },
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => (typeof ref.get === 'function' ? await ref.get() : { size: ref.size ?? 0, docs: ref.docs ?? [] }),
          set: (ref: any, data: any) => { if (ref?.set) ref.set(data); },
          update: vi.fn(),
        };
        return await cb(tx);
      },
    });
  });

  const getReq = (url: string, token: string = 'token-master') =>
    new NextRequest(url, { headers: { authorization: `Bearer ${token}` } });

  const postReq = (url: string, body: any, token: string = 'token-master') =>
    new NextRequest(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': 'k-iso-1' }, body: JSON.stringify(body) });

  it('포털 토큰 → 403 PORTAL_ACCOUNT (verifyUser 경유, verifyFirebaseIdToken 만 목)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'portal-account-uid', portal: true });

    const getRes = await GET(getReq('http://localhost:3000/api/sales/portal-users?client_id=CLI_SAME', 'portal-tok'));
    expect(getRes.status).toBe(403);
    expect((await getRes.json()).error).toBe('PORTAL_ACCOUNT');

    const postRes = await invitePost(postReq('http://localhost:3000/api/sales/portal-users/invite', { client_id: 'CLI_SAME', email: 'p@test.com', name: '홍' }, 'portal-tok'));
    expect(postRes.status).toBe(403);
    expect((await postRes.json()).error).toBe('PORTAL_ACCOUNT');
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('권한 없는 직원 → 403 PORTAL_ADMIN_FORBIDDEN·쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-no-perm', email: 'staff@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    mocks.checkWritePermission.mockResolvedValue(false);

    const getRes = await GET(getReq('http://localhost:3000/api/sales/portal-users?client_id=CLI_SAME', 'token-staff'));
    expect(getRes.status).toBe(403);
    expect((await getRes.json()).code).toBe('PORTAL_ADMIN_FORBIDDEN');

    const postRes = await invitePost(postReq('http://localhost:3000/api/sales/portal-users/invite', { client_id: 'CLI_SAME', email: 'p@test.com', name: '홍' }, 'token-staff'));
    expect(postRes.status).toBe(403);
    expect((await postRes.json()).code).toBe('PORTAL_ADMIN_FORBIDDEN');
    expect(Object.keys(writtenDocs).length).toBe(0);
  });

  it('다른 회사 client_id 및 없는 ID → 404 NOT_FOUND 동일, 쓰기 0, Auth 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u1', email: 'master@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });

    for (const testId of ['CLI_OTHER_CO', 'CLI_NON_EXISTENT']) {
      const getRes = await GET(getReq(`http://localhost:3000/api/sales/portal-users?client_id=${testId}`));
      expect(getRes.status).toBe(404);
      expect((await getRes.json()).code).toBe('NOT_FOUND');

      const postRes = await invitePost(postReq('http://localhost:3000/api/sales/portal-users/invite', { client_id: testId, email: 'p@test.com', name: '홍' }));
      expect(postRes.status).toBe(404);
      expect((await postRes.json()).code).toBe('NOT_FOUND');

      expect(mocks.getUserByEmail).not.toHaveBeenCalled();
      expect(Object.keys(writtenDocs).length).toBe(0);
    }
  });

  it('같은 회사 거래처 → 200', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-u1', email: 'master@test.com', email_verified: true, auth_time: 1000, mfa_auth_time: 1000 });
    const notFoundErr: any = new Error('not found');
    notFoundErr.code = 'auth/user-not-found';
    mocks.getUserByEmail.mockRejectedValue(notFoundErr);

    const getRes = await GET(getReq('http://localhost:3000/api/sales/portal-users?client_id=CLI_SAME'));
    expect(getRes.status).toBe(200);

    const postRes = await invitePost(postReq('http://localhost:3000/api/sales/portal-users/invite', { client_id: 'CLI_SAME', email: 'p@test.com', name: '홍' }));
    expect(postRes.status).toBe(200);
    expect(Object.keys(writtenDocs).length).toBeGreaterThan(0);
  });
});
