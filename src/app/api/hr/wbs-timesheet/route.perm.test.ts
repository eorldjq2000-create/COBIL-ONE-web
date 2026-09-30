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
  const actual = await importOriginal<any>();
  return {
    ...actual,
    checkWritePermission: mocks.checkWritePermission,
    checkViewPermission: mocks.checkViewPermission,
  };
});

import { GET, POST } from './route';

describe('/api/hr/wbs-timesheet route permission tests (attempt 4)', () => {
  const company_code = 'COMP-A';
  let mockSet: any;
  let timesheetsStore: Map<string, any>;
  let projectsStore: Map<string, any>;
  let usersStore: Map<string, any>;

  const validTask = {
    action: 'CREATE_TASK',
    project_id: 'proj-1',
    project_name: '코빌원 ERP 3차',
    task_name: '기능 개발',
    assignee_uid: 'emp-1',
    planned_hours: 16,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockImplementation(async (d: any) => timesheetsStore.set('new-task-id', d));
    timesheetsStore = new Map([
      ['t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }],
      ['t-2', { assignee_uid: 'sawon-hr', created_at: '2026-09-02T09:00:00+09:00' }],
    ]);
    projectsStore = new Map([
      ['proj-1', { project_name: '코빌원 ERP 3차', budget: 50000000 }],
    ]);
    usersStore = new Map([
      ['emp-1', { user_name: '김철수', company_code, role: 'staff', rank: '사원' }],
      ['sawon-hr', { user_name: '이사원', company_code, role: 'staff', rank: '사원' }],
    ]);

    const docMock = (coll: string, id = 'doc-id') => ({
      id,
      get: vi.fn(async () => {
        const d = coll === 'Users' ? usersStore.get(id) : (coll === 'Projects' ? projectsStore.get(id) : timesheetsStore.get(id));
        return { exists: !!d, id, data: () => d };
      }),
      set: mockSet,
    });

    const collMock = (coll: string) => ({
      doc: vi.fn((id?: string) => docMock(coll, id)),
      get: vi.fn(async () => {
        const source = coll === 'Projects' ? projectsStore : timesheetsStore;
        return { docs: Array.from(source.entries()).map(([id, d]) => ({ id, data: () => d })) };
      }),
      where: vi.fn((f: string, op: string, v: any) => ({
        get: vi.fn(async () => ({ docs: Array.from(timesheetsStore.entries()).filter(([_, d]) => d[f] === v).map(([id, d]) => ({ id, data: () => d })) })),
      })),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((n: string) => n === 'Companies' ? { doc: vi.fn(() => ({ collection: vi.fn(collMock) })) } : collMock(n)),
    });
  });

  it('1. 사원 + 권한표만 canViewHR → GET 관리자 범위 / POST CREATE_TASK 403 + 쓰기 0회', async () => {
    const callerUser = {
      uid: 'sawon-hr',
      company_code,
      role: 'staff',
      rank: '사원',
      rankPermissionMatrix: { 사원: { canViewHR: true } },
    };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'sawon-hr', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(false);

    // GET: 관리자 범위 (전체 목록)
    const getRes = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.tasks.length).toBe(2);

    // POST: 403 차단 및 쓰기 0회
    const postRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', {
      method: 'POST',
      body: JSON.stringify(validTask),
    }));
    expect(postRes.status).toBe(403);
    const postJson = await postRes.json();
    expect(postJson.error).toBe('작업 생성 권한이 없습니다 (팀장 이상)');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('2. 사원 + checkWritePermission(canWriteProduction) true → POST 허용', async () => {
    const callerUser = {
      uid: 'sawon-prod',
      company_code,
      role: 'staff',
      rank: '사원',
    };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'sawon-prod', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.checkWritePermission.mockResolvedValue(true);

    const postRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', {
      method: 'POST',
      body: JSON.stringify(validTask),
    }));
    expect([200, 201]).toContain(postRes.status);
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('sawon-prod', company_code, 'canWriteProduction', expect.anything());
  });
});
