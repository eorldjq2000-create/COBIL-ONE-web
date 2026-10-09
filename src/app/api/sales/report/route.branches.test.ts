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

describe('GET /api/sales/report multi-branch selection (BRV1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    salesFixtures = [];
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
  });

  it('전사 사용자 + branches=B1,B2 → 쿼리에 where("branch_uid", "in", ["B1", "B2"]) 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'COMP_1', role: 'master', rank: '대표' },
    });

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31&branches=B1,B2');
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(mocks.salesOrdersWhere).toHaveBeenCalledWith('branch_uid', 'in', ['B1', 'B2']);
  });

  it('지점 사용자 + branches=other(B2) → 파라미터 무시하고 자기 지점(["B1", "공통"])만 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u2', company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31&branches=B2');
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(mocks.salesOrdersWhere).toHaveBeenCalledWith('branch_uid', 'in', ['B1', '공통']);
  });

  it('파라미터 없음 → 전사 사용자는 branch_uid in 필터 미호출 (기존 동작)', async () => {
    mocks.verifyUser.mockResolvedValue({
      userData: { uid: 'u1', company_code: 'COMP_1', role: 'master', rank: '대표' },
    });

    const req = new NextRequest('http://localhost/api/sales/report?from=2026-01-01&to=2026-01-31');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const calls = mocks.salesOrdersWhere.mock.calls;
    const branchInCall = calls.find((c: any[]) => c[0] === 'branch_uid' && c[1] === 'in');
    expect(branchInCall).toBeUndefined();
  });
});
