import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';
import { PATCH as tasksPatch } from './tasks/route';
import { DELETE as eventsDelete } from '../dashboard/events/route';

const makeReq = (action: string, payload: any) =>
  new NextRequest('http://localhost:3000/api/collaboration', {
    method: 'POST',
    body: JSON.stringify({ action, payload }),
  });

describe('POST /api/collaboration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('APPROVE_RESIGNATION_AUTO_MIGRATION', () => {
    it('rejects resignation migration when user is staff (non-master) with 403', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' } });
      const setMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: setMock })) })) })) })),
        batch: vi.fn(() => ({ commit: vi.fn() })),
      });
      const res = await POST(makeReq('APPROVE_RESIGNATION_AUTO_MIGRATION', { resignationData: { employee_id: 'emp-1', successor_id: 'succ-1' } }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain('대표(master)만 실행할 수 있습니다');
      expect(setMock).not.toHaveBeenCalled();
    });

    it('rejects resignation migration when successor is from another company with 400', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' } });
      const userDocs: Record<string, any> = {
        'emp-1': { exists: true, data: () => ({ company_code: 'COMP-A' }) },
        'succ-foreign': { exists: true, data: () => ({ company_code: 'COMP-B' }) },
      };
      const setMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((c: string) => c === 'Users'
          ? { doc: vi.fn((id: string) => ({ get: vi.fn().mockResolvedValue(userDocs[id] || { exists: false }) })) }
          : { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: setMock })) })) })) }),
        batch: vi.fn(() => ({ commit: vi.fn() })),
      });
      const res = await POST(makeReq('APPROVE_RESIGNATION_AUTO_MIGRATION', { resignationData: { employee_id: 'emp-1', successor_id: 'succ-foreign' } }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('후임자 계정이 존재하지 않거나 동일 회사 소속이 아닙니다');
      expect(setMock).not.toHaveBeenCalled();
    });

    it('allows resignation migration when user is master and successor is in same company', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' } });
      const userDocs: Record<string, any> = {
        'emp-1': { exists: true, data: () => ({ company_code: 'COMP-A' }) },
        'succ-1': { exists: true, data: () => ({ company_code: 'COMP-A' }) },
      };
      const setMock = vi.fn().mockResolvedValue({});
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((c: string) => c === 'Users'
          ? { doc: vi.fn((id: string) => ({ get: vi.fn().mockResolvedValue(userDocs[id] || { exists: false }) })) }
          : { doc: vi.fn(() => ({ collection: vi.fn(() => ({
              doc: vi.fn(() => ({ set: setMock })),
              where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ size: 1, docs: [{ ref: { id: 'c1' } }] }) }))
            })) })) }),
        batch: vi.fn(() => ({ update: vi.fn(), commit: vi.fn().mockResolvedValue({}) })),
      });
      const res = await POST(makeReq('APPROVE_RESIGNATION_AUTO_MIGRATION', { resignationData: { employee_id: 'emp-1', successor_id: 'succ-1' } }));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(setMock).toHaveBeenCalled();
    });
  });

  describe('AS_PARTS_DEDUCT', () => {
    it('rejects AS_PARTS_DEDUCT with negative quantity -3 with 400', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      mocks.checkWritePermission.mockResolvedValue(true);
      const runTxMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn() })), runTransaction: runTxMock });

      const res = await POST(makeReq('AS_PARTS_DEDUCT', { partId: 'part-1', deductQty: -3 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('차감 수량은 1 이상의 정수여야 합니다');
      expect(runTxMock).not.toHaveBeenCalled();
    });

    it('rejects AS_PARTS_DEDUCT when user lacks write permissions with 403', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      mocks.checkWritePermission.mockResolvedValue(false);
      const runTxMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn() })), runTransaction: runTxMock });

      const res = await POST(makeReq('AS_PARTS_DEDUCT', { partId: 'part-1', deductQty: 5 }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain('생산 또는 창고 쓰기 권한이 없습니다');
      expect(runTxMock).not.toHaveBeenCalled();
    });
  });
});

describe('Tasks PATCH and Events DELETE Permissions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  const mockAdminWithDoc = (docData: any, updateMock?: any, deleteMock?: any) => {
    const doc = {
      exists: true,
      data: () => docData,
      get: vi.fn().mockImplementation(async () => doc),
      update: updateMock || vi.fn(),
      delete: deleteMock || vi.fn(),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => doc) })) })) })),
    });
    return doc;
  };

  describe('PATCH /api/collaboration/tasks', () => {
    it('남의 작업(일반 직원) PATCH 시 403 및 update 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff_1', userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', user_name: '직원1' } });
      const updateMock = vi.fn();
      mockAdminWithDoc({ created_by_uid: 'other', created_by: '다른작성자', assignee: '다른담당자', assignee_uid: 'other' }, updateMock);
      const res = await tasksPatch(new NextRequest('http://localhost:3000/api/collaboration/tasks', { method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'COMPLETED' }) }));
      expect(res.status).toBe(403);
      expect(updateMock).toHaveBeenCalledTimes(0);
    });

    it('담당자(일반 직원) 본인 작업 PATCH 시 200 허용', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'assignee_1', userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', user_name: '담당자1' } });
      const updateMock = vi.fn().mockResolvedValue({});
      mockAdminWithDoc({ created_by_uid: 'other', assignee: '담당자1', assignee_uid: 'assignee_1' }, updateMock);
      const res = await tasksPatch(new NextRequest('http://localhost:3000/api/collaboration/tasks', { method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'COMPLETED' }) }));
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledTimes(1);
    });

    it('uid 필드 있는 작업에 동명이인(이름은 같으나 uid 다름) PATCH 시 403 및 update 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff_chulsoo_2', userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', user_name: '김철수' } });
      const updateMock = vi.fn();
      mockAdminWithDoc({ created_by_uid: 'staff_chulsoo_1', created_by: '김철수', assignee_uid: 'other_assignee', assignee: '이영희' }, updateMock);
      const res = await tasksPatch(new NextRequest('http://localhost:3000/api/collaboration/tasks', { method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'COMPLETED' }) }));
      expect(res.status).toBe(403);
      expect(updateMock).toHaveBeenCalledTimes(0);
    });

    it('uid 필드가 전혀 없는 레거시 작업의 경우 작성자 이름 일치 시 200 허용', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff_legacy', userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', user_name: '김철수' } });
      const updateMock = vi.fn().mockResolvedValue({});
      mockAdminWithDoc({ created_by: '김철수', assignee: '이영희' }, updateMock);
      const res = await tasksPatch(new NextRequest('http://localhost:3000/api/collaboration/tasks', { method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'COMPLETED' }) }));
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('DELETE /api/dashboard/events', () => {
    it('남의 일정(일반 직원) DELETE 시 403 및 delete 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff_1', userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', user_name: '직원1' } });
      const deleteMock = vi.fn();
      mockAdminWithDoc({ uid: 'other', created_by: '다른작성자', title: '비공개 일정' }, undefined, deleteMock);
      const res = await eventsDelete(new NextRequest('http://localhost:3000/api/dashboard/events?eventId=e1', { method: 'DELETE' }));
      expect(res.status).toBe(403);
      expect(deleteMock).toHaveBeenCalledTimes(0);
    });
  });
});
