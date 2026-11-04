import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  const checkViewPermission = vi.fn();
  return { companyDocGet, verifyUser, checkViewPermission };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

const makeQueryMock = (collectionName: string, fixtures: any[]) => {
  const queryObj: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeQueryMock(collectionName, filtered);
    }),
    count: vi.fn(() => ({
      get: vi.fn(async () => ({ data: () => ({ count: fixtures.length }) })),
    })),
    get: vi.fn(async () => ({
      docs: fixtures.map((f) => ({
        id: f.id,
        data: () => f,
      })),
    })),
  };
  return queryObj;
};

let soFixtures: any[] = [];

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'SalesOrders') {
                return makeQueryMock('SalesOrders', soFixtures);
              }
              return makeQueryMock(subCol, []);
            }),
          })),
        };
      }
      return makeQueryMock(colName, []);
    }),
  },
}));

import { GET } from './route';

describe('GET /api/dashboard/stats branch isolation (BRF1)', () => {
  const nowIso = new Date().toISOString();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    soFixtures = [
      { id: 'so-1', branch_uid: 'B1', total_amount: 100000, client_name: '고객B1', status: 'APPROVED', created_at: nowIso },
      { id: 'so-2', branch_uid: 'B2', total_amount: 200000, client_name: '고객B2', status: 'APPROVED', created_at: nowIso },
      { id: 'so-3', branch_uid: '공통', total_amount: 50000, client_name: '고객공통', status: 'APPROVED', created_at: nowIso },
      { id: 'so-4', total_amount: 30000, client_name: '고객필드없음', status: 'APPROVED', created_at: nowIso },
    ];
  });

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 문서 집계)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(380000);
    expect(json.stats.sales).toBe('4');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(150000);
    expect(json.stats.sales).toBe('2');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(c) on·이사·master -> 전부 집계', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(380000);
    expect(json.stats.sales).toBe('4');
  });

  it('(d) Companies 읽기 1회 검증', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    await GET(new NextRequest('http://localhost/api/dashboard/stats'));
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
