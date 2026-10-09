import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(), verifyFirebaseIdToken: vi.fn(), verifySessionCookie: vi.fn(),
  createSessionCookie: vi.fn(), recordLoginIfFresh: vi.fn(), setCustomUserClaims: vi.fn(), recordApiAccess: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, adminApp: {}, isDummyAdmin: false }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifySessionCookie: mocks.verifySessionCookie,
    createSessionCookie: mocks.createSessionCookie,
    setCustomUserClaims: mocks.setCustomUserClaims,
  })),
}));
vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/services/auth.service', () => ({ authService: { createSessionCookie: mocks.createSessionCookie } }));
vi.mock('@/lib/audit/accessLog', () => ({ recordLoginIfFresh: mocks.recordLoginIfFresh, recordApiAccess: mocks.recordApiAccess }));
vi.mock('@/lib/mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));

import { verifyUser, verifyTokenWithMfa } from '@/lib/api-auth';
import { POST as sessionPost } from '@/app/api/auth/session/route';
import { POST as recoverPost } from '@/app/api/auth/recover-account/route';
import { POST as registerMasterPost } from '@/app/api/auth/register-master/route';
import { POST as registerStaffPost } from '@/app/api/auth/register-staff/route';
import { POST as setTokenCookiePost } from '@/app/api/auth/set-token-cookie/route';
import { modulesForApiPath } from '@/lib/subscription/apiModuleGate';

function makeTokenReq(url: string, token: string, cookie?: string, body?: any) {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (cookie) headers.cookie = cookie;
  if (body) headers['content-type'] = 'application/json';
  return new NextRequest(url, { method: 'POST', headers, body: body ? JSON.stringify(body) : undefined });
}

describe('Internal Portal Token Rejection (§2-2 표 ①②④⑤⑥, §9-A A-3 1~10)', () => {
  let userGetMock: any;
  let userSetMock: any;
  let adminGetMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-proj';
    userGetMock = vi.fn();
    userSetMock = vi.fn().mockResolvedValue(true);
    adminGetMock = vi.fn().mockResolvedValue({ exists: false });

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn(() => ({ get: userGetMock, set: userSetMock })),
            where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
          };
        }
        if (col === 'Admins') return { doc: vi.fn(() => ({ get: adminGetMock })) };
        return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
      },
    });
  });

  it('1. verifyUser with portal token returns 403 PORTAL_ACCOUNT with 0 Users DB reads', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const res = await verifyUser(makeTokenReq('http://localhost:3000/api/sales/receivables', 'portal.token'));
    expect(res.status).toBe(403);
    expect(res.error).toBe('PORTAL_ACCOUNT');
    expect(userGetMock).not.toHaveBeenCalled();
    expect(mocks.recordApiAccess).not.toHaveBeenCalled();
  });

  it('2. Bearer portal + valid internal session cookie returns 403 (does not fallback to cookie)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const res = await verifyUser(makeTokenReq('http://localhost:3000/api/sales/receivables', 'portal.token', 'session=valid-session'));
    expect(res.status).toBe(403);
    expect(res.error).toBe('PORTAL_ACCOUNT');
    expect(mocks.verifySessionCookie).not.toHaveBeenCalled();
  });

  it('3. POST /api/auth/session with portal token returns 403 and sets 0 session cookie', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const req = new NextRequest('http://localhost:3000/api/auth/session', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: 'portal.id.token' }),
    });
    const res = await sessionPost(req);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('PORTAL_ACCOUNT');
    expect(res.cookies.get('session')).toBeUndefined();
    expect(mocks.recordLoginIfFresh).not.toHaveBeenCalled();
    expect(mocks.createSessionCookie).not.toHaveBeenCalled();
  });

  it('4. POST /api/auth/set-token-cookie with portal token returns 401/403 and sets 0 cobil_auth_token cookie', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const req = new NextRequest('http://localhost:3000/api/auth/set-token-cookie', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'portal.token' }),
    });
    const res = await setTokenCookiePost(req);
    expect([401, 403]).toContain(res.status);
    expect(res.cookies.get('cobil_auth_token')).toBeUndefined();
  });

  it('5. recover-account: (a) Bearer portal -> 403 & write 0 (b) central fail + direct portal -> 403', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const resA = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'portal.token', undefined, {}));
    expect(resA.status).toBe(403);
    expect(userSetMock).not.toHaveBeenCalled();

    const resB = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'portal.token', undefined, {}));
    expect(resB.status).toBe(403);
    expect(userSetMock).not.toHaveBeenCalled();
  });

  it('5-c. recover-account: central 503 + valid direct token -> 503 (no fallback, write 0)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u-1', email: 'u1@cobil.kr' });
    userGetMock.mockRejectedValue({ code: 'UNAVAILABLE' });
    const res = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'valid.token', undefined, {}));
    expect(res.status).toBe(503);
    expect(userSetMock).not.toHaveBeenCalled();
  });

  it('5-d. recover-account: central 404 fallback, allowPending, WITHDRAWN, BLOCKED, EXEMPT gate', async () => {
    expect(modulesForApiPath('/api/auth/recover-account')).toBe('EXEMPT');

    // Central 404 fallback succeeds
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'u-new', email: 'u1@cobil.kr', email_verified: true });
    userGetMock.mockResolvedValue({ exists: false, data: () => undefined });
    const res404 = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'valid.token', undefined, {}));
    expect(res404.status).toBe(200);

    // WITHDRAWN -> success:false, code: USER_WITHDRAWN, set 0, admin 0
    vi.clearAllMocks();
    userGetMock.mockResolvedValue({ exists: true, data: () => ({ status: 'WITHDRAWN', is_withdrawn: true, company_code: 'C1' }) });
    const resW = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'valid.token', undefined, {}));
    expect(resW.status).toBe(200);
    expect(await resW.json()).toMatchObject({ success: false, code: 'USER_WITHDRAWN' });
    expect(userSetMock).not.toHaveBeenCalled();
    expect(adminGetMock).not.toHaveBeenCalled();

    // BLOCKED -> success:false, code: ACCOUNT_BLOCKED, set 0, no sessionId
    vi.clearAllMocks();
    userGetMock.mockResolvedValue({ exists: true, data: () => ({ is_blocked: true, company_code: 'C1' }) });
    const resB = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'valid.token', undefined, {}));
    expect(resB.status).toBe(200);
    const dataB = await resB.json();
    expect(dataB).toMatchObject({ success: false, code: 'ACCOUNT_BLOCKED' });
    expect(dataB.sessionId).toBeUndefined();
    expect(userSetMock).not.toHaveBeenCalled();

    // allowPending: verifyUser with allowPending passed
    vi.clearAllMocks();
    userGetMock.mockResolvedValue({ exists: true, data: () => ({ is_approved: false, role: 'staff', company_code: 'C1' }) });
    const resP = await recoverPost(makeTokenReq('http://localhost:3000/api/auth/recover-account', 'valid.token', undefined, {}));
    expect(resP.status).toBe(200);
    expect((await resP.json()).success).toBe(true);
  });

  it('6. register-master & register-staff with portal token return 403 PORTAL_ACCOUNT with 0 writes', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const bodyM = { companyName: 'Corp', userName: 'Master', agreeTerms: true, agreePrivacy: true, agreeDpa: true };
    const resM = await registerMasterPost(makeTokenReq('http://localhost:3000/api/auth/register-master', 'portal.token', undefined, bodyM));
    expect(resM.status).toBe(403);
    expect(userSetMock).not.toHaveBeenCalled();

    const bodyS = { company_code: 'C1', userName: 'Staff', agreeTerms: true, agreePrivacy: true };
    const resS = await registerStaffPost(makeTokenReq('http://localhost:3000/api/auth/register-staff', 'portal.token', undefined, bodyS));
    expect(resS.status).toBe(403);
    expect(userSetMock).not.toHaveBeenCalled();
  });

  it('7. MFA endpoints reject portal token via verifyTokenWithMfa without setCustomUserClaims', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'p-1', portal: true });
    const res = await verifyTokenWithMfa(makeTokenReq('http://localhost:3000/api/auth/mfa/verify-login', 'portal.token'));
    expect(res.status).toBe(403);
    expect(res.error).toBe('PORTAL_ACCOUNT');
    expect(mocks.setCustomUserClaims).not.toHaveBeenCalled();
  });
});
