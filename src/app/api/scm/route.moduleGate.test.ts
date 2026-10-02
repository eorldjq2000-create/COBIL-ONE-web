import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyUser: vi.fn(),
  handleScmAction: vi.fn(),
  checkWritePermission: vi.fn(),
  checkCompanyModules: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/lib/subscription/apiModuleGate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/subscription/apiModuleGate')>();
  return {
    ...actual,
    checkCompanyModules: mocks.checkCompanyModules,
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/services/scm/scm.service', () => ({
  handleScmAction: mocks.handleScmAction,
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

describe('scm/route moduleGate', () => {
  let companiesDocGet: any;

  const postReq = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost/api/scm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    companiesDocGet = vi.fn();
    mocks.checkCompanyModules.mockImplementation(async (_comp: string, modules: string[], role?: string) => {
      if (role === 'admin') return true;
      const doc = await companiesDocGet();
      if (!doc || !doc.exists) return false;
      const data = typeof doc.data === 'function' ? doc.data() : doc.data;
      if (data?.subscriptionStatus !== 'ACTIVE') return false;
      return modules.some((m) => data?.activeModules?.[m]?.status === 'ACTIVE');
    });

    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: {
        company_code: 'COMP_1',
        role: 'staff',
        custom_permissions: {
          canViewLogistics: true,
          canViewOrders: true,
        },
      },
      status: 200,
    });

    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.handleScmAction.mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Companies') {
          return {
            doc: () => ({
              get: companiesDocGet,
              collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
            }),
          };
        }
        return { doc: () => ({ get: vi.fn() }) };
      },
    });
  });

  it('production only: CREATE_WORKORDER passes, CREATE_ESTIMATE returns 403 MODULE_NOT_SUBSCRIBED', async () => {
    companiesDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: {
          production: { status: 'ACTIVE' },
        },
      }),
    });

    const okRes = await POST(postReq({ action: 'CREATE_WORKORDER' }));
    expect(okRes.status).toBe(200);

    const deniedRes = await POST(postReq({ action: 'CREATE_ESTIMATE' }));
    expect(deniedRes.status).toBe(403);
    const body = await deniedRes.json();
    expect(body).toEqual({ error: 'MODULE_NOT_SUBSCRIBED' });
  });

  it('sales only: INBOUND_CHECK passes, AUDIT_INVENTORY returns 403 MODULE_NOT_SUBSCRIBED', async () => {
    companiesDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: {
          sales: { status: 'ACTIVE' },
        },
      }),
    });

    const okRes = await POST(postReq({ action: 'INBOUND_CHECK' }));
    expect(okRes.status).toBe(200);

    const deniedRes = await POST(postReq({ action: 'AUDIT_INVENTORY' }));
    expect(deniedRes.status).toBe(403);
    const body = await deniedRes.json();
    expect(body).toEqual({ error: 'MODULE_NOT_SUBSCRIBED' });
  });
});
