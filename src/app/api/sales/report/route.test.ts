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
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeSalesQueryMock(filtered);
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

describe('GET /api/sales/report (SREP1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    salesFixtures = [];
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
  });

  it('미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', userData: null });
    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('조회 권한 없음 403·쿼리 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'TEST_CC', role: 'staff' },
    });
    mocks.checkViewPermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(mocks.salesOrdersWhere).not.toHaveBeenCalled();
    expect(mocks.salesOrdersGet).not.toHaveBeenCalled();
  });

  it('범위 오류 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'TEST_CC', role: 'admin' },
    });
    const req = new NextRequest('http://localhost/api/sales/report?from=2026-03-10&to=2026-02-01');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('START_AFTER_END');
  });

  it('5001건 → truncated: true 및 5000건만 집계', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'TEST_CC', role: 'admin' },
    });
    salesFixtures = Array.from({ length: 5001 }, (_, i) => ({
      id: `ord_${i}`,
      client_name: 'Client_A',
      amount: 10,
      status: 'APPROVED',
      created_at: { toDate: () => new Date('2026-01-15T00:00:00Z') },
    }));

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.truncated).toBe(true);
    expect(body.total.count).toBe(5000);
    expect(body.total.amount).toBe(50000);
  });

  it('스위치 켜짐 B1 직원 → B1·공통만 집계', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: {
        uid: 'u1',
        company_code: 'TEST_CC',
        role: 'staff',
        branch_uid: 'B1',
        rank: '사원',
      },
    });
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });

    salesFixtures = [
      { id: '1', client: 'A', amount: 1000, status: 'APPROVED', branch_uid: 'B1', created_at: { toDate: () => new Date('2026-01-10T00:00:00Z') } },
      { id: '2', client: 'B', amount: 2000, status: 'APPROVED', branch_uid: 'B2', created_at: { toDate: () => new Date('2026-01-11T00:00:00Z') } },
      { id: '3', client: 'C', amount: 500, status: 'APPROVED', branch_uid: '공통', created_at: { toDate: () => new Date('2026-01-12T00:00:00Z') } },
    ];

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total.count).toBe(2);
    expect(body.total.amount).toBe(1500);
    expect(body.topClients.map((c: any) => c.name)).toEqual(['A', 'C']);
  });

  it('스위치 꺼짐 → 전부 집계', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: {
        uid: 'u1',
        company_code: 'TEST_CC',
        role: 'staff',
        branch_uid: 'B1',
        rank: '사원',
      },
    });
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });

    salesFixtures = [
      { id: '1', client: 'A', amount: 1000, status: 'APPROVED', branch_uid: 'B1', created_at: { toDate: () => new Date('2026-01-10T00:00:00Z') } },
      { id: '2', client: 'B', amount: 2000, status: 'APPROVED', branch_uid: 'B2', created_at: { toDate: () => new Date('2026-01-11T00:00:00Z') } },
      { id: '3', client: 'C', amount: 500, status: 'APPROVED', branch_uid: '공통', created_at: { toDate: () => new Date('2026-01-12T00:00:00Z') } },
    ];

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total.count).toBe(3);
    expect(body.total.amount).toBe(3500);
  });
});
