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

let recFixtures: any[] = [];

const makeRecQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeRecQueryMock(filtered);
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

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'clientReceivables') {
                return makeRecQueryMock(recFixtures);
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

describe('GET /api/sales/receivables branch isolation (BRF1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recFixtures = [
      { id: 'r-1', type: 'SALE', amount: 10000, client_name: '고객B1', branch_id: 'B1', branch_uid: 'B1' },
      { id: 'r-2', type: 'SALE', amount: 20000, client_name: '고객B2', branch_id: 'B2', branch_uid: 'B2' },
      { id: 'r-3', type: 'SALE', amount: 5000, client_name: '고객공통', branch_id: '공통', branch_uid: '공통' },
      { id: 'r-4', type: 'SALE', amount: 3000, client_name: '고객필드없음' },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/sales/receivables');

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
    const names = json.clients.map((c: any) => c.client_name);
    expect(names).toContain('고객B1');
    expect(names).toContain('고객필드없음');
    expect(names).not.toContain('고객B2');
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
    const names = json.clients.map((c: any) => c.client_name);
    expect(names).toContain('고객B1');
    expect(names).toContain('고객공통');
    expect(names).not.toContain('고객B2');
    expect(names).not.toContain('고객필드없음');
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
    const names = json.clients.map((c: any) => c.client_name);
    expect(names).toContain('고객B1');
    expect(names).toContain('고객B2');
    expect(names).toContain('고객공통');
    expect(names).toContain('고객필드없음');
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
