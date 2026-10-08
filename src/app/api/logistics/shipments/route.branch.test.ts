import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyUser = vi.fn();
  return { companyDocGet, verifyUser };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'SH-0001'),
}));

vi.mock('@/lib/logistics/executeShipment', () => ({
  executeShipment: vi.fn(async () => ({ success: true })),
}));

let shipFixtures: any[] = [];

const makeShipQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      } else if (field === 'branch_id' && op === '==') {
        filtered = filtered.filter((f) => f.branch_id === val);
      }
      return makeShipQueryMock(filtered);
    }),
    orderBy: vi.fn(() => ({
      limit: vi.fn(() => ({
        get: vi.fn(async () => ({
          docs: fixtures.map((f) => ({
            id: f.id,
            data: () => f,
          })),
        })),
      })),
    })),
    limit: vi.fn(() => ({
      get: vi.fn(async () => ({
        docs: fixtures.map((f) => ({
          id: f.id,
          data: () => f,
        })),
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
              if (subCol === 'Shipments') {
                return makeShipQueryMock(shipFixtures);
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

describe('GET /api/logistics/shipments branch isolation (BRF1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shipFixtures = [
      { id: 'sh-1', branch_id: 'B1', branch_uid: 'B1', tracking_no: 'TRK-B1' },
      { id: 'sh-2', branch_id: 'B2', branch_uid: 'B2', tracking_no: 'TRK-B2' },
      { id: 'sh-3', branch_id: '공통', branch_uid: '공통', tracking_no: 'TRK-COMMON' },
      { id: 'sh-4', tracking_no: 'TRK-NOBRANCH' },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/logistics/shipments');

  it('(a) off·지점 직원 -> 변경 전과 동일 (기존 이름 필터 결과 포함)', async () => {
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
    expect(res.status).toBe(200);
    const json = await res.json();
    const ids = json.shipments.map((s: any) => s.id);
    expect(ids).toContain('sh-1');
    expect(ids).not.toContain('sh-2');
    expect(ids).not.toContain('sh-3');
    expect(ids).not.toContain('sh-4');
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
    const ids = json.shipments.map((s: any) => s.id);
    expect(ids).toContain('sh-1');
    expect(ids).toContain('sh-3');
    expect(ids).not.toContain('sh-2');
    expect(ids).not.toContain('sh-4');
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
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const ids = json.shipments.map((s: any) => s.id);
    expect(ids).toContain('sh-1');
    expect(ids).toContain('sh-2');
    expect(ids).toContain('sh-3');
    expect(ids).toContain('sh-4');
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

    await GET(makeReq());
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
