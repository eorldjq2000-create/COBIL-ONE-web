import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  const checkViewPermission = vi.fn();
  const salesOrdersWhere = vi.fn();
  const salesOrdersGet = vi.fn();
  return {
    companyDocGet,
    verifyUser,
    checkViewPermission,
    salesOrdersWhere,
    salesOrdersGet,
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

let salesFixtures: any[] = [];

const makeSalesQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      mocks.salesOrdersWhere(field, op, val);
      return makeSalesQueryMock(fixtures);
    }),
    orderBy: vi.fn(() => q),
    limit: vi.fn(() => q),
    get: vi.fn(async () => {
      mocks.salesOrdersGet();
      return {
        docs: fixtures.map((f, idx) => ({
          id: f.id || `doc_${idx}`,
          data: () => f,
        })),
      };
    }),
  };
  return q;
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'SalesOrders') {
                return makeSalesQueryMock(salesFixtures);
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  })),
}));

import { GET } from './route';

describe('GET /api/sales/report auth status propagation (SMALL2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    salesFixtures = [];
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
  });

  it('verifyUser 403 MFA_ENROLL_REQUIRED 반환 시 응답도 403 및 동일 error 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'MFA_ENROLL_REQUIRED',
      status: 403,
    });
    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MFA_ENROLL_REQUIRED');
    expect(mocks.salesOrdersGet).not.toHaveBeenCalled();
  });

  it('verifyUser 401 Unauthorized 반환 시 응답도 401', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });
    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.salesOrdersGet).not.toHaveBeenCalled();
  });

  it('성공 시 200 반환 및 Firestore 쿼리 1회 호출', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'TEST_CC', role: 'admin' },
      status: 200,
    });
    salesFixtures = [
      {
        id: 'ord_1',
        client_name: 'Client_A',
        amount: 1000,
        status: 'APPROVED',
        created_at: { toDate: () => new Date('2026-01-15T00:00:00Z') },
      },
    ];

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total.count).toBe(1);
    expect(body.total.amount).toBe(1000);
    expect(mocks.salesOrdersGet).toHaveBeenCalledTimes(1);
  });
});
