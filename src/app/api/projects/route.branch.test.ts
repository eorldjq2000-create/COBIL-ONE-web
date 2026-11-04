import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('Projects API Branch Isolation (/api/projects)', () => {
  const projectFixtures = [
    { id: 'p-hq', project_code: 'PJ-0001', project_name: '본사 프로젝트', branch_uid: 'HQ' },
    { id: 'p-b1', project_code: 'PJ-0002', project_name: '부산지점 프로젝트', branch_uid: 'B1' },
    { id: 'p-b2', project_code: 'PJ-0003', project_name: '대구지점 프로젝트', branch_uid: 'B2' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupMockDb = (branchIsolationEnabled: boolean) => {
    const makeQuery = (items: typeof projectFixtures) => ({
      where: vi.fn((field: string, op: string, val: any) => {
        let filtered = items;
        if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
          filtered = filtered.filter((f) => val.includes(f.branch_uid));
        }
        return makeQuery(filtered);
      }),
      get: vi.fn(async () => ({
        docs: items.map((f) => ({ id: f.id, data: () => f })),
      })),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({
                exists: true,
                data: () => ({ branch_isolation: branchIsolationEnabled }),
              })),
              collection: vi.fn((subCol: string) => {
                if (subCol === 'Projects') {
                  return makeQuery(projectFixtures);
                }
                return { get: async () => ({ docs: [] }) };
              }),
            })),
          };
        }
        return {};
      }),
    });
  };

  it('지점 격리 ON + B1 지점 직원: B1 및 공통 프로젝트만 조회된다', async () => {
    setupMockDb(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: {
        uid: 'user-b1',
        company_code: 'CORP-1',
        role: 'staff',
        rank: '사원',
        branch_uid: 'B1',
      },
    });

    const res = await GET(new NextRequest('http://localhost/api/projects'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    const codes = body.projects.map((p: any) => p.project_code);
    expect(codes).toContain('PJ-0002');
    expect(codes).not.toContain('PJ-0003');
  });

  it('지점 격리 ON + 본사(HQ) 직원: 전사 프로젝트를 모두 조회할 수 있다', async () => {
    setupMockDb(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-hq',
      userData: {
        uid: 'user-hq',
        company_code: 'CORP-1',
        role: 'staff',
        rank: '과장',
        branch_uid: 'HQ',
      },
    });

    const res = await GET(new NextRequest('http://localhost/api/projects'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.projects).toHaveLength(3);
  });

  it('지점 격리 OFF: 일반 지점 직원도 전사 프로젝트를 모두 조회할 수 있다', async () => {
    setupMockDb(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: {
        uid: 'user-b1',
        company_code: 'CORP-1',
        role: 'staff',
        rank: '사원',
        branch_uid: 'B1',
      },
    });

    const res = await GET(new NextRequest('http://localhost/api/projects'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.projects).toHaveLength(3);
  });
});
