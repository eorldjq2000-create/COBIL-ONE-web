import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn(), logWORMEvent: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), delete: vi.fn(() => 'delete-field') },
}));
vi.mock('./staffUpdateExecutor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./staffUpdateExecutor')>();
  return { ...actual, executeStaffUpdate: vi.fn(actual.executeStaffUpdate) };
});

import { POST } from './route';
import { executeStaffUpdate } from './staffUpdateExecutor';

describe('/api/hr/staff route tests', () => {
  const company_code = 'COMP-A';
  beforeEach(() => { vi.clearAllMocks(); });

  const setupMockDb = (targetUserData: any, callerUserData: any, companyMatrix: any = null, companyExtra: any = {}) => {
    const batchUpdateMock = vi.fn();
    const batchCommitMock = vi.fn().mockResolvedValue(undefined);
    let currentTargetData = { ...targetUserData };

    const targetDocRef = {
      id: 'target-uid-1',
      get: vi.fn().mockImplementation(() => {
        const snapData = { ...currentTargetData };
        return Promise.resolve({ exists: targetUserData !== null, data: () => snapData, ref: targetDocRef });
      }),
    };

    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((docId: string) => {
              if (docId === 'target-uid-1') return targetDocRef;
              if (docId === callerUserData?.uid) return { get: vi.fn().mockResolvedValue({ exists: true, data: () => callerUserData }) };
              return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code, ...targetUserData }) }) };
            }),
            where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [] }),
          };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ rankPermissionMatrix: companyMatrix, ...companyExtra }) }),
              collection: vi.fn((subCol: string) => subCol === 'AuditTrailLogs'
                ? { doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })) }
                : { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ forEach: vi.fn() }) }),
            })),
          };
        }
        return {};
      }),
      batch: vi.fn(() => ({
        update: batchUpdateMock.mockImplementation((_ref: any, updates: any) => { currentTargetData = { ...currentTargetData, ...updates }; }),
        commit: batchCommitMock,
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    return { mockDb, batchUpdateMock, batchCommitMock };
  };

  it('1. 본인 입사일 수정 시도 시 403 반환 및 쓰기 0회 (master 제외)', async () => {
    const callerUser = { uid: 'hr-user-1', company_code, role: 'staff', rank: '과장', permission_level: 80, branch: '본사', custom_permissions: { canWriteHR: true } };
    mocks.verifyUser.mockResolvedValue({ uid: 'hr-user-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2023-01-01', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'hr-user-1', updates: { join_date: '2022-05-01' } }) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('본인 입사일은 수정할 수 없습니다');
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('2. 지점장이 다른 지점 직원의 입사일 수정 시도 시 403 반환 및 쓰기 0회', async () => {
    const callerUser = { uid: 'manager-branch-a', company_code, role: 'staff', rank: '부장', permission_level: 80, branch: '강남지점', custom_permissions: { canViewHR: true, canWriteHR: true } };
    mocks.verifyUser.mockResolvedValue({ uid: 'manager-branch-a', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '서초지점', join_date: '2024-01-01', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2024-02-01' } }) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('다른 지점 직원의 개별 권한을 수정할 수 없습니다');
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('3. 입사일 형식 오류(YYYY-MM-DD 아님) 또는 미래 날짜(>31일) 시 400 반환 및 쓰기 0회', async () => {
    const callerUser = { uid: 'admin-1', company_code, role: 'admin', rank: '이사', permission_level: 90, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2024-01-01', work_type: '근무자' }, callerUser);
    const r1 = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2024/01/01' } }) });
    expect((await POST(r1)).status).toBe(400);
    const r2 = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2099-12-31' } }) });
    expect((await POST(r2)).status).toBe(400);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('4. 인사권한자의 정상 입사일 수정 시 200 반환 및 WORM 로그 기록', async () => {
    const callerUser = { uid: 'admin-1', company_code, role: 'admin', rank: '이사', permission_level: 90, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2024-01-01', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2023-05-10' } }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(
      expect.objectContaining({ company_code, targetModule: 'Users.join_date', targetId: 'target-uid-1', changesBefore: { join_date: '2024-01-01' }, changesAfter: { join_date: '2023-05-10' } })
    );
  });

  it('5. canViewHR 직원이 본인 rank 를 "대표" 로 → 403 및 executeStaffUpdate 0회·Users update 0회', async () => {
    const callerUser = { uid: 'hr-user-1', company_code, role: 'staff', rank: '사원', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'hr-user-1', userData: callerUser, status: 200 });
    const { batchCommitMock, batchUpdateMock } = setupMockDb({ company_code, branch: '본사', rank: '사원' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'hr-user-1', updates: { rank: '대표' } }) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('본인의 직급·권한·승인 상태는 수정할 수 없습니다.');
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchUpdateMock).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('6. canViewHR 부장이 사원 대상에게 canViewAllPayroll true → 403·쓰기 0회', async () => {
    const callerUser = { uid: 'mgr-1', company_code, role: 'staff', rank: '부장', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: callerUser, status: 200 });
    const { batchCommitMock, batchUpdateMock } = setupMockDb({ company_code, branch: '본사', rank: '사원', custom_permissions: {} }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { custom_permissions: { canViewAllPayroll: true } } }), });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('이 권한은 대표(master)만 부여할 수 있습니다.');
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchUpdateMock).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('7. 정상: 부장이 사원 대상 rank "대리" → 200·executeStaffUpdate 1회 및 permission_level 3 포함', async () => {
    const callerUser = { uid: 'mgr-1', company_code, role: 'staff', rank: '부장', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: callerUser, status: 200 });
    const { batchCommitMock, batchUpdateMock } = setupMockDb({ company_code, branch: '본사', rank: '사원', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { rank: '대리' } }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(executeStaffUpdate).toHaveBeenCalledTimes(1);
    expect(executeStaffUpdate).toHaveBeenCalledWith(expect.objectContaining({ safeUpdates: expect.objectContaining({ rank: '대리', permission_level: 3 }) }));
    expect(batchUpdateMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rank: '대리', permission_level: 3 }));
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });

  it('8. 퇴직자 전환 시 permission_level 1 포함', async () => {
    const callerUser = { uid: 'mgr-1', company_code, role: 'staff', rank: '부장', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: callerUser, status: 200 });
    const { batchCommitMock, batchUpdateMock } = setupMockDb({ company_code, branch: '본사', rank: '대리', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { work_type: '퇴직자' } }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(executeStaffUpdate).toHaveBeenCalledTimes(1);
    expect(batchUpdateMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rank: '사원', permission_level: 1, work_type: '퇴직자' }));
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });

  it('9. 사원이 상급자 퇴직자 전환 403·쓰기 0회', async () => {
    const callerUser = { uid: 'staff-1', company_code, role: 'staff', rank: '사원', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'staff-1', userData: callerUser, status: 200 });
    const { batchCommitMock, batchUpdateMock } = setupMockDb({ company_code, branch: '본사', rank: '이사', work_type: '근무자' }, callerUser);
    const req = new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { work_type: '퇴직자' } }) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchUpdateMock).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('10. 가드가 회사 권한표·합성 기준을 읽어 넘기는지 확인 (권한표 보유 200, 쓰기 기준 미달(90) 403, 기준 미설정 시 기본 40으로 200)', async () => {
    const callerUser = { uid: 'mgr-1', company_code, role: 'staff', rank: '부장', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: callerUser, status: 200 });
    const postReq = (updates: any) => new NextRequest('http://localhost:3000/api/hr/staff', { method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates }) });

    const { batchCommitMock: c1 } = setupMockDb({ company_code, branch: '본사', rank: '사원' }, callerUser, { 부장: { canWriteFinance: true } });
    const res1 = await POST(postReq({ custom_permissions: { canWriteFinance: true } }));
    expect(res1.status).toBe(200); expect(c1).toHaveBeenCalledTimes(1);

    const { batchCommitMock: c2 } = setupMockDb({ company_code, branch: '본사', rank: '사원' }, callerUser, null, { permissionSettings: { defaultWriteRankLevel: 90 } });
    const res2 = await POST(postReq({ custom_permissions: { canWriteFinance: true } }));
    expect(res2.status).toBe(403);
    expect((await res2.json()).error).toBe('본인에게 없는 권한은 부여할 수 없습니다.');
    expect(c2).toHaveBeenCalledTimes(0);

    const { batchCommitMock: c3 } = setupMockDb({ company_code, branch: '본사', rank: '사원' }, callerUser, null);
    const res3 = await POST(postReq({ custom_permissions: { canWriteFinance: true } }));
    expect(res3.status).toBe(200); expect(c3).toHaveBeenCalledTimes(1);
  });
});
