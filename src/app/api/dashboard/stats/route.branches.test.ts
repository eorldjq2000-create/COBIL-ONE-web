import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  const checkViewPermission = vi.fn();
  const whereCalls: Array<[string, string, any]> = [];
  return { companyDocGet, verifyUser, checkViewPermission, whereCalls };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

let soFixtures: any[] = [];

const makeQueryMock = (collectionName: string, fixtures: any[]) => {
  const queryObj: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      mocks.whereCalls.push([field, op, val]);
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

describe('GET /api/dashboard/stats multi-branch selection (BRV1)', () => {
  const nowIso = new Date().toISOString();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.whereCalls.length = 0;
    soFixtures = [
      { id: 'so-1', branch_uid: 'B1', total_amount: 100000, client_name: '고객B1', status: 'APPROVED', created_at: nowIso },
      { id: 'so-2', branch_uid: 'B2', total_amount: 200000, client_name: '고객B2', status: 'APPROVED', created_at: nowIso },
      { id: 'so-3', branch_uid: 'B3', total_amount: 50000, client_name: '고객B3', status: 'APPROVED', created_at: nowIso },
      { id: 'so-4', branch_uid: '공통', total_amount: 30000, client_name: '고객공통', status: 'APPROVED', created_at: nowIso },
    ];
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
  });

  it('전사 사용자 + branches=B1,B2 → 쿼리에 in ["B1", "B2"] 적용 및 합산', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', role: 'master', rank: '대표' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats?branches=B1,B2'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(300000);
    expect(json.stats.sales).toBe('2');

    const branchInCall = mocks.whereCalls.find(
      ([field, op, val]) => field === 'branch_uid' && op === 'in' && Array.isArray(val)
    );
    expect(branchInCall).toBeDefined();
    expect(branchInCall![2]).toEqual(['B1', 'B2']);
  });

  it('지점 사용자 + branches=other(B2) → 파라미터 무시하고 자기 지점(B1 + 공통)만 집계', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats?branches=B2'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(130000); // B1(100000) + 공통(30000)

    const branchInCall = mocks.whereCalls.find(
      ([field, op, val]) => field === 'branch_uid' && op === 'in' && Array.isArray(val)
    );
    expect(branchInCall).toBeDefined();
    expect(branchInCall![2]).toEqual(['B1', '공통']);
  });

  it('전사 사용자 + 파라미터 없음 → 기존 전체 집계 동작 (branch_uid in 필터 미적용)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', role: 'master', rank: '대표' },
    });

    const res = await GET(new NextRequest('http://localhost/api/dashboard/stats'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.orders.totalAmount).toBe(380000);

    const branchInCall = mocks.whereCalls.find(
      ([field, op]) => field === 'branch_uid' && op === 'in'
    );
    expect(branchInCall).toBeUndefined();
  });
});
