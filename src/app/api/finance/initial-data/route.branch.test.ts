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

let accountFixtures: any[] = [];
let projectFixtures: any[] = [];

const makeCollectionQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeCollectionQueryMock(filtered);
    }),
    get: vi.fn(async () => ({
      docs: fixtures.map((f) => ({
        id: f.id,
        data: () => f,
      })),
    })),
    doc: vi.fn(() => ({
      create: vi.fn(async () => {}),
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
              if (subCol === 'Accounts') return makeCollectionQueryMock(accountFixtures);
              if (subCol === 'Projects') return makeCollectionQueryMock(projectFixtures);
              if (subCol === 'Clients') return makeCollectionQueryMock([]);
              return makeCollectionQueryMock([]);
            }),
          })),
        };
      }
      return makeCollectionQueryMock([]);
    }),
  })),
}));

import { GET } from './route';

describe('GET /api/finance/initial-data branch isolation (BRF1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accountFixtures = [
      { id: '101', code: '101', name: '현금-B1', branch_uid: 'B1', active: true },
      { id: '102', code: '102', name: '당좌-B2', branch_uid: 'B2', active: true },
      { id: '103', code: '103', name: '보통-공통', branch_uid: '공통', active: true },
      { id: '104', code: '104', name: '미등록-필드없음', active: true },
      { id: '135', code: '135', name: '부가세대급금', branch_uid: '공통', active: true },
    ];
    projectFixtures = [
      { id: 'p1', project_name: 'P-B1', branch_uid: 'B1' },
      { id: 'p2', project_name: 'P-B2', branch_uid: 'B2' },
      { id: 'p3', project_name: 'P-공통', branch_uid: '공통' },
      { id: 'p4', project_name: 'P-필드없음' },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/finance/initial-data');

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 계정과목 및 프로젝트 포함)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const codes = json.accounts.map((a: any) => a.code);
    expect(codes).toContain('101');
    expect(codes).toContain('102');
    expect(codes).toContain('103');
    expect(codes).toContain('104');
    expect(codes).toContain('135');
    const pNames = json.projects.map((p: any) => p.project_name);
    expect(pNames).toContain('P-B1');
    expect(pNames).toContain('P-B2');
    expect(pNames).toContain('P-공통');
    expect(pNames).toContain('P-필드없음');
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

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const codes = json.accounts.map((a: any) => a.code);
    expect(codes).toContain('101');
    expect(codes).toContain('103');
    expect(codes).toContain('135');
    expect(codes).not.toContain('102');
    expect(codes).not.toContain('104');
    const pNames = json.projects.map((p: any) => p.project_name);
    expect(pNames).toContain('P-B1');
    expect(pNames).toContain('P-공통');
    expect(pNames).not.toContain('P-B2');
    expect(pNames).not.toContain('P-필드없음');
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
    const codes = json.accounts.map((a: any) => a.code);
    expect(codes).toContain('101');
    expect(codes).toContain('102');
    expect(codes).toContain('103');
    expect(codes).toContain('104');
    expect(codes).toContain('135');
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
