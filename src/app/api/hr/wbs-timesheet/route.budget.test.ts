import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    checkWritePermission: mocks.checkWritePermission,
    checkViewPermission: mocks.checkViewPermission,
  };
});

import { GET } from './route';

// 공수 화면 프로젝트 예산은 관리자(checkIsManager)에게만 — 일반 직원 응답엔 null
describe('/api/hr/wbs-timesheet GET 예산 노출', () => {
  const company_code = 'COMP-A';
  const projects = new Map<string, Record<string, unknown>>([
    ['proj-1', { project_name: '코빌원 ERP 3차', budget: 50000000 }],
    ['proj-2', { name: '구형 프로젝트', total_budget: 1200000 }],
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    const toDocs = (m: Map<string, Record<string, unknown>>) =>
      Array.from(m.entries()).map(([id, d]) => ({ id, data: () => d }));
    const collMock = (coll: string) => ({
      get: vi.fn(async () => ({ docs: coll === 'Projects' ? toDocs(projects) : [] })),
      where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
      doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: false, data: () => undefined })) })),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((n: string) => (n === 'Companies' ? { doc: vi.fn(() => ({ collection: vi.fn(collMock) })) } : collMock(n))),
    });
  });

  const getProjects = async () => {
    const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
    expect(res.status).toBe(200);
    return (await res.json()).projects as Array<{ id: string; budget: number | null }>;
  };

  it('관리자 아님(사원·권한 없음) → 모든 프로젝트 budget null', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code, role: 'staff', rank: '사원' } });
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.checkWritePermission.mockResolvedValue(false);
    const list = await getProjects();
    expect(list).toHaveLength(2);
    expect(list.every((p) => p.budget === null)).toBe(true);
  });

  it('관리자(master) → 숫자 예산 그대로', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'boss', userData: { company_code, role: 'master', rank: '대표' } });
    const list = await getProjects();
    expect(list.find((p) => p.id === 'proj-1')?.budget).toBe(50000000);
    expect(list.find((p) => p.id === 'proj-2')?.budget).toBe(1200000);
  });
});
