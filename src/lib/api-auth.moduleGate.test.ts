import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('./firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  adminApp: mocks.adminApp,
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })),
}));
vi.mock('./verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('./mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: vi.fn() }));

import { verifyUser } from './api-auth';

describe('api-auth verifyUser moduleGate', () => {
  let companiesDocGet: ReturnType<typeof vi.fn>;
  let usersDocGet: ReturnType<typeof vi.fn>;

  const reqFor = (path: string, authHeader = 'Bearer token-1') =>
    new NextRequest(`http://localhost${path}`, { headers: { Authorization: authHeader } });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-proj';
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email_verified: true });

    companiesDocGet = vi.fn();
    usersDocGet = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Companies') {
          return { doc: () => ({ get: companiesDocGet }) };
        }
        if (col === 'Users') {
          return { doc: () => ({ get: usersDocGet }) };
        }
        return { doc: () => ({ get: vi.fn() }) };
      },
    });
  });

  it('1. hr-only company: /api/hr/attendance 200, /api/finance/journal 403 MODULE_NOT_SUBSCRIBED', async () => {
    usersDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_HR', role: 'staff', is_approved: true }),
    });
    companiesDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: { hr: { status: 'ACTIVE' } },
      }),
    });

    const okRes = await verifyUser(reqFor('/api/hr/attendance'));
    expect(okRes.status).toBe(200);

    const deniedRes = await verifyUser(reqFor('/api/finance/journal'));
    expect(deniedRes).toEqual({ error: 'MODULE_NOT_SUBSCRIBED', status: 403 });
  });

  it('2. active trial: /api/finance 200', async () => {
    usersDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_TRIAL', role: 'staff', is_approved: true }),
    });
    companiesDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'TRIAL',
        trial_ends_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    });

    const res = await verifyUser(reqFor('/api/finance'));
    expect(res.status).toBe(200);
  });

  it('3. admin role: 200 regardless of module subscription', async () => {
    usersDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_ADMIN', role: 'admin', is_approved: true }),
    });

    const res = await verifyUser(reqFor('/api/production/orders'));
    expect(res.status).toBe(200);
    expect(companiesDocGet).not.toHaveBeenCalled();
  });

  it('4. exempt routes (/api/auth/session, /api/dashboard/stats) read company document 0 times', async () => {
    usersDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_EXEMPT', role: 'staff', is_approved: true }),
    });

    const res1 = await verifyUser(reqFor('/api/auth/session'));
    expect(res1.status).toBe(200);

    const res2 = await verifyUser(reqFor('/api/dashboard/stats'));
    expect(res2.status).toBe(200);

    expect(companiesDocGet).toHaveBeenCalledTimes(0);
  });

  it('5. sales-only company: /api/trade/purchase-orders 200, /api/production/orders 403', async () => {
    usersDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_SALES', role: 'staff', is_approved: true }),
    });
    companiesDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: { sales: { status: 'ACTIVE' } },
      }),
    });

    const okRes = await verifyUser(reqFor('/api/trade/purchase-orders'));
    expect(okRes.status).toBe(200);

    const deniedRes = await verifyUser(reqFor('/api/production/orders'));
    expect(deniedRes).toEqual({ error: 'MODULE_NOT_SUBSCRIBED', status: 403 });
  });
});
