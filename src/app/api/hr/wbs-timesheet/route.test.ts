import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(), checkViewPermission: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  checkWritePermission: mocks.checkWritePermission,
  checkViewPermission: mocks.checkViewPermission,
}));

import { GET, POST } from './route';

describe('WBS Timesheet API (/api/hr/wbs-timesheet)', () => {
  let mockSet: any, mockUpdate: any;
  let timesheetsStore: Map<string, any>, projectsStore: Map<string, any>, usersStore: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn(); mockUpdate = vi.fn();
    timesheetsStore = new Map(); projectsStore = new Map(); usersStore = new Map();
    usersStore.set('emp-1', { user_name: '김철수', company_code: 'COMP-A', role: 'staff', rank: '사원' });
    usersStore.set('mgr-1', { user_name: '이팀장', company_code: 'COMP-A', role: 'staff', rank: '팀장' });
    projectsStore.set('proj-1', { project_name: '코빌원 ERP 3차', budget: 50000000 });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(false);

    const docMock = (coll: string, id = `id-${Date.now()}`) => ({
      id,
      get: vi.fn(async () => {
        const d = coll === 'Users' ? usersStore.get(id) : (coll === 'Projects' ? projectsStore.get(id) : timesheetsStore.get(id));
        return { exists: !!d, id, data: () => d };
      }),
      set: mockSet.mockImplementation(async (d: any) => timesheetsStore.set(id, d)),
      update: mockUpdate.mockImplementation(async (u: any) => timesheetsStore.set(id, { ...timesheetsStore.get(id), ...u })),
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

  describe('GET /api/hr/wbs-timesheet', () => {
    it('인증 실패 시 401을 반환한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      expect((await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'))).status).toBe(401);
    });

    it('관리자는 전체 작업 및 프로젝트 목록을 조회한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' });
      timesheetsStore.set('t-2', { assignee_uid: 'emp-2', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.projects.length).toBe(1);
      expect(json.tasks.length).toBe(2);
    });

    it('일반 사원은 본인 담당 작업만 조회한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원', permission_level: 10 } });
      mocks.checkWritePermission.mockResolvedValue(false);
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' });
      timesheetsStore.set('t-2', { assignee_uid: 'emp-2', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.tasks.length).toBe(1);
      expect(json.tasks[0].assignee_uid).toBe('emp-1');
    });

    it('사원 + 권한표 canViewHR true -> 관리자 범위', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'sawon-hr', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' } });
      mocks.checkViewPermission.mockResolvedValue(true); mocks.checkWritePermission.mockResolvedValue(false);
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); timesheetsStore.set('t-2', { assignee_uid: 'sawon-hr', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200); expect((await res.json()).tasks.length).toBe(2);
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('sawon-hr', 'COMP-A', 'canViewHR', expect.anything(), expect.anything());
    });

    it('사원 + canViewHR false + canWriteProduction true -> 관리자 범위', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'sawon-prod', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' } });
      mocks.checkViewPermission.mockResolvedValue(false); mocks.checkWritePermission.mockResolvedValue(true);
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); timesheetsStore.set('t-2', { assignee_uid: 'sawon-prod', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200); expect((await res.json()).tasks.length).toBe(2);
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('sawon-prod', 'COMP-A', 'canViewHR', expect.anything(), expect.anything());
      expect(mocks.checkWritePermission).toHaveBeenCalledWith('sawon-prod', 'COMP-A', 'canWriteProduction', expect.anything());
    });

    it('사원 + 권한표 전부 false -> 본인 범위', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'sawon-no', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' } });
      mocks.checkViewPermission.mockResolvedValue(false); mocks.checkWritePermission.mockResolvedValue(false);
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); timesheetsStore.set('t-2', { assignee_uid: 'sawon-no', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200); const json = await res.json();
      expect(json.tasks.length).toBe(1); expect(json.tasks[0].assignee_uid).toBe('sawon-no');
    });

    it('팀장 -> 관리자 범위', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '팀장' } });
      mocks.checkViewPermission.mockResolvedValue(false); mocks.checkWritePermission.mockResolvedValue(false);
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); timesheetsStore.set('t-2', { assignee_uid: 'mgr-1', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/wbs-timesheet'));
      expect(res.status).toBe(200); expect((await res.json()).tasks.length).toBe(2);
    });
  });

  describe('POST /api/hr/wbs-timesheet', () => {
    it('사원이 CREATE_TASK 시도 시 403을 반환하며 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원', permission_level: 10 } });
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', {
        method: 'POST', body: JSON.stringify({ action: 'CREATE_TASK', project_id: 'proj-1', project_name: 'P1', task_name: 'T1', assignee_uid: 'emp-1', planned_hours: 16 }),
      }));
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('담당자가 아닌 사람이 LOG_HOURS 시도 시 403을 반환하며 쓰기 0회', async () => {
      timesheetsStore.set('t-1', { assignee_uid: 'emp-1', status: 'OPEN', actual_hours: 0 });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'other', userData: { company_code: 'COMP-A', role: 'staff' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', {
        method: 'POST', body: JSON.stringify({ action: 'LOG_HOURS', task_id: 't-1', hours: 4 }),
      }));
      expect(res.status).toBe(403);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('0.3시간 또는 25시간 입력 시 400을 반환하며 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      const r1 = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'LOG_HOURS', task_id: 't-1', hours: 0.3 }) }));
      expect(r1.status).toBe(400);
      const r2 = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'LOG_HOURS', task_id: 't-1', hours: 25 }) }));
      expect(r2.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('APPROVED 상태인 작업에 LOG_HOURS 시도 시 409를 반환하며 쓰기 0회', async () => {
      timesheetsStore.set('t-app', { assignee_uid: 'emp-1', status: 'APPROVED', actual_hours: 16 });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'LOG_HOURS', task_id: 't-app', hours: 4 }) }));
      expect(res.status).toBe(409);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('SUBMITTED가 아닌 작업 APPROVE 시도 시 409를 반환하며 쓰기 0회', async () => {
      timesheetsStore.set('t-open', { assignee_uid: 'emp-1', status: 'OPEN', actual_hours: 8 });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'APPROVE', task_id: 't-open' }) }));
      expect(res.status).toBe(409);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('정상 흐름: CREATE_TASK -> LOG_HOURS -> SUBMIT -> APPROVE', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '팀장' } });
      const cRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', {
        method: 'POST', body: JSON.stringify({ action: 'CREATE_TASK', project_id: 'proj-1', project_name: 'P1', task_name: 'T1', assignee_uid: 'emp-1', planned_hours: 20 }),
      }));
      expect(cRes.status).toBe(201);
      const taskId = (await cRes.json()).task.id;

      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      const lRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'LOG_HOURS', task_id: taskId, hours: 7.5 }) }));
      expect(lRes.status).toBe(200);
      expect(timesheetsStore.get(taskId).actual_hours).toBe(7.5);

      const sRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'SUBMIT', task_id: taskId }) }));
      expect(sRes.status).toBe(200);
      expect(timesheetsStore.get(taskId).status).toBe('SUBMITTED');

      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      const aRes = await POST(new NextRequest('http://localhost/api/hr/wbs-timesheet', { method: 'POST', body: JSON.stringify({ action: 'APPROVE', task_id: taskId }) }));
      expect(aRes.status).toBe(200);
      expect(timesheetsStore.get(taskId).status).toBe('APPROVED');
      expect(timesheetsStore.get(taskId).approved_by).toBe('mgr-1');
    });
  });
});
