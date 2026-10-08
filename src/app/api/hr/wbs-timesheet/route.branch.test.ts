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

let projectFixtures: any[] = [];

const makeProjectQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeProjectQueryMock(filtered);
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
              if (subCol === 'Projects') {
                return makeProjectQueryMock(projectFixtures);
              }
              if (subCol === 'Timesheets') {
                return {
                  get: async () => ({ docs: [] }),
                  where: vi.fn(() => ({ get: async () => ({ docs: [] }) })),
                };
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

describe('GET /api/hr/wbs-timesheet branch isolation (BRF1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectFixtures = [
      { id: 'p-1', project_name: 'P-B1', branch_uid: 'B1' },
      { id: 'p-2', project_name: 'P-B2', branch_uid: 'B2' },
      { id: 'p-3', project_name: 'P-공통', branch_uid: '공통' },
      { id: 'p-4', project_name: 'P-필드없음' },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/hr/wbs-timesheet');

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 프로젝트 포함)', async () => {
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
    const pNames = json.projects.map((p: any) => p.project_name);
    expect(pNames).toContain('P-B1');
    expect(pNames).toContain('P-B2');
    expect(pNames).toContain('P-공통');
    expect(pNames).toContain('P-필드없음');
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
