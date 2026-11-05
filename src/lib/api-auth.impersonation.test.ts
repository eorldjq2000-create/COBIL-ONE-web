import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('./firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, adminApp: mocks.adminApp }));
vi.mock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })) }));
vi.mock('./verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('./mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: vi.fn() }));
vi.mock('@/lib/billing/userModuleGate', () => ({ checkApiModuleAccess: vi.fn(async () => ({ ok: true })) }));

import { verifyUser, verifyTokenWithMfa } from './api-auth';

function setupDb(sessionData?: Record<string, unknown> | null, userData?: Record<string, unknown>) {
  const eventsAdd = vi.fn().mockResolvedValue({ id: 'evt-1' });
  const sessionDocGet = vi.fn().mockResolvedValue({
    exists: sessionData !== null && sessionData !== undefined,
    data: () => sessionData,
  });

  const userDocGet = vi.fn().mockResolvedValue({
    exists: userData !== undefined,
    data: () => userData,
  });

  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn((col: string) => {
      if (col === 'ImpersonationSessions' || col === 'SupportAccessSessions') {
        return {
          doc: vi.fn(() => ({
            get: sessionDocGet,
            collection: vi.fn((sub: string) => (sub === 'events' ? { add: eventsAdd } : {})),
          })),
        };
      }
      if (col === 'Users') {
        return { doc: vi.fn(() => ({ get: userDocGet })) };
      }
      return { doc: vi.fn(() => ({ get: vi.fn() })) };
    }),
  });

  return { sessionDocGet, userDocGet, eventsAdd };
}

const req = (url: string, method = 'GET', auth = 'Bearer token') =>
  new NextRequest(url, { method, headers: { Authorization: auth } });

describe('Impersonation Server Enforcement (ADM-F6)', () => {
  const future = new Date(Date.now() + 1800000);
  const activeSession = { status: 'ACTIVE', expires_at: future, admin_uid: 'adm-1' };
  const baseUserData = { company_code: 'cc-1', role: 'admin', is_approved: true };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-proj';
  });

  it('rejects non-GET/HEAD methods with 403 IMPERSONATION_READ_ONLY', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', imp: true, sid: 's-1' });
    setupDb(activeSession, baseUserData);

    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const res = await verifyUser(req('http://localhost/api/inventory', m));
      expect(res).toMatchObject({ status: 403, error: 'IMPERSONATION_READ_ONLY', code: 'IMPERSONATION_READ_ONLY' });
    }
  });

  it('rejects blocklisted GET routes with 403 IMPERSONATION_ROUTE_BLOCKED', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', imp: true, sid: 's-1' });
    setupDb(activeSession, baseUserData);

    const blocked = [
      'http://localhost/api/payroll',
      'http://localhost/api/payroll/summary',
      'http://localhost/api/hr/team-payroll',
      'http://localhost/api/billing/payments',
      'http://localhost/api/auth/mfa/setup',
      'http://localhost/api/settings/api-keys',
      'http://localhost/api/settings/rank-permissions',
      'http://localhost/api/costing/runs/oct/export',
    ];

    for (const url of blocked) {
      const res = await verifyUser(req(url, 'GET'));
      expect(res).toMatchObject({ status: 403, error: 'IMPERSONATION_ROUTE_BLOCKED', code: 'IMPERSONATION_ROUTE_BLOCKED' });
    }
  });

  it('rejects when impersonation session is missing or inactive with 401', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', imp: true, sid: 's-missing' });
    setupDb(null, baseUserData);

    const res = await verifyUser(req('http://localhost/api/inventory', 'GET'));
    expect(res).toMatchObject({ status: 401, error: 'IMPERSONATION_SESSION_EXPIRED' });
  });

  it('rejects when impersonation session is expired with 401', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', imp: true, sid: 's-exp' });
    const past = new Date(Date.now() - 5000);
    setupDb({ status: 'ACTIVE', expires_at: past, admin_uid: 'adm-1' }, baseUserData);

    const res = await verifyUser(req('http://localhost/api/inventory', 'GET'));
    expect(res).toMatchObject({ status: 401, error: 'IMPERSONATION_SESSION_EXPIRED' });
  });

  it('allows non-blocked GET route with active session and records audit event', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', imp: true, sid: 's-1', admin: 'adm-1' });
    const { eventsAdd } = setupDb(activeSession, baseUserData);

    const res = await verifyUser(req('http://localhost/api/inventory', 'GET'));
    expect(res).toMatchObject({ uid: 'cust-1', userData: baseUserData, status: 200, isImpersonation: true });
    expect(eventsAdd).toHaveBeenCalledWith(expect.objectContaining({
      path: '/api/inventory',
      method: 'GET',
      admin_uid: 'adm-1',
    }));
  });

  it('resolves virtual uid using target_uid claim', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'imp:adm-1:cc-1',
      target_uid: 'cust-real-1',
      imp: true,
      sid: 's-1',
      admin: 'adm-1',
    });
    setupDb(activeSession, baseUserData);

    const res = await verifyUser(req('http://localhost/api/inventory', 'GET'));
    expect(res).toMatchObject({ uid: 'cust-real-1', userData: baseUserData, status: 200, isImpersonation: true });
  });

  it('rejects non-GET/HEAD methods and revoked sessions on direct verifyTokenWithMfa calls', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'cust-1', target_uid: 'cust-1', imp: true, sid: 's-1' });
    setupDb(activeSession, baseUserData);

    const postRes = await verifyTokenWithMfa(req('http://localhost/api/hr/set-claims', 'POST'));
    expect(postRes).toMatchObject({ status: 403, error: 'IMPERSONATION_READ_ONLY', code: 'IMPERSONATION_READ_ONLY' });

    setupDb(null, baseUserData);
    const revokedRes = await verifyTokenWithMfa(req('http://localhost/api/companies/branch-isolation', 'GET'));
    expect(revokedRes).toMatchObject({ status: 401, error: 'IMPERSONATION_SESSION_EXPIRED' });
  });
});
