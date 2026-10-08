import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  const checkWritePermission = vi.fn();
  return { companyDocGet, verifyUser, checkWritePermission };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'RET-0001'),
}));

vi.mock('@/services/sales/salesReturn', () => ({
  processSalesReturn: vi.fn(async () => ({ success: true })),
}));

let returnFixtures: any[] = [];

const makeReturnQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'shipment_id' && op === '==') {
        filtered = filtered.filter((f) => f.shipment_id === val);
      } else if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeReturnQueryMock(filtered);
    }),
    get: vi.fn(async () => ({
      docs: fixtures.map((f) => ({
        id: f.id,
        data: () => f,
      })),
    })),
  };
  return q;
};

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'SalesReturns') {
                return makeReturnQueryMock(returnFixtures);
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  },
}));

import { GET } from './route';

describe('GET /api/sales/returns branch isolation (BRF1)', () => {
  const nowIso = new Date().toISOString();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    returnFixtures = [
      { id: 'ret-1', return_no: 'RET-B1', shipment_id: 'SHP-1', branch_id: 'B1', branch_uid: 'B1', created_at: nowIso },
      { id: 'ret-2', return_no: 'RET-B2', shipment_id: 'SHP-1', branch_id: 'B2', branch_uid: 'B2', created_at: nowIso },
      { id: 'ret-3', return_no: 'RET-COMMON', shipment_id: 'SHP-1', branch_id: '공통', branch_uid: '공통', created_at: nowIso },
      { id: 'ret-4', return_no: 'RET-NOBRANCH', shipment_id: 'SHP-1', created_at: nowIso },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/sales/returns?shipmentId=SHP-1');

  it('(a) off·지점 직원 -> 변경 전과 동일 (기존 이름 필터에 의해 타지점 감지 403)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch: 'B1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    // 변경 전: 모든 문서(ret-1, ret-2, ret-3, ret-4)가 조회되어 ret-2(B2)에서 403 반환
    expect(res.status).toBe(403);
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
      userData: { company_code: 'COMP_1', branch: 'B1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const returnNos = json.items.map((i: any) => i.returnNo);
    expect(returnNos).toContain('RET-B1');
    expect(returnNos).toContain('RET-COMMON');
    expect(returnNos).not.toContain('RET-B2');
    expect(returnNos).not.toContain('RET-NOBRANCH');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(c) on·이사·master -> 전부 포함', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', branch: 'B1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const returnNos = json.items.map((i: any) => i.returnNo);
    expect(returnNos).toContain('RET-B1');
    expect(returnNos).toContain('RET-B2');
    expect(returnNos).toContain('RET-COMMON');
    expect(returnNos).toContain('RET-NOBRANCH');
  });

  it('(d) Companies 읽기 1회 검증', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch: 'B1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    await GET(makeReq());
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
