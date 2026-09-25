import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), delete: vi.fn(() => 'delete-field') },
}));

import { POST } from './route';

describe('/api/hr/staff route tests', () => {
  const company_code = 'COMP-A';

  beforeEach(() => { vi.clearAllMocks(); });

  const setupMockDb = (targetUserData: any, callerUserData: any) => {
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
              if (docId === callerUserData?.uid) {
                return { get: vi.fn().mockResolvedValue({ exists: true, data: () => callerUserData }) };
              }
              return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code, ...targetUserData }) }) };
            }),
            where: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ docs: [] }),
          };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              collection: vi.fn((subCol: string) => {
                if (subCol === 'AuditTrailLogs') {
                  return { doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })) };
                }
                return { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ forEach: vi.fn() }) };
              }),
            })),
          };
        }
        return {};
      }),
      batch: vi.fn(() => ({
        update: batchUpdateMock.mockImplementation((_ref: any, updates: any) => {
          currentTargetData = { ...currentTargetData, ...updates };
        }),
        commit: batchCommitMock,
      })),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
    return { mockDb, batchUpdateMock, batchCommitMock };
  };

  it('1. 본인 입사일 수정 시도 시 403 반환 및 쓰기 0회 (master 제외)', async () => {
    const callerUser = { uid: 'hr-user-1', company_code, role: 'admin', rank: '과장', permission_level: 80, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'hr-user-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2023-01-01', work_type: '근무자' }, callerUser);

    const req = new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'hr-user-1', updates: { join_date: '2022-05-01' } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('본인 입사일은 수정할 수 없습니다');
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('2. 지점장이 다른 지점 직원의 입사일 수정 시도 시 403 반환 및 쓰기 0회', async () => {
    const callerUser = { uid: 'manager-branch-a', company_code, role: 'staff', rank: '부장', permission_level: 80, branch: '강남지점' };
    mocks.verifyUser.mockResolvedValue({ uid: 'manager-branch-a', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '서초지점', join_date: '2024-01-01', work_type: '근무자' }, callerUser);

    const req = new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2024-02-01' } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('다른 지점 직원의 개별 권한을 수정할 수 없습니다');
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('3. 입사일 형식 오류(YYYY-MM-DD 아님) 또는 미래 날짜(>31일) 시 400 반환 및 쓰기 0회', async () => {
    const callerUser = { uid: 'admin-1', company_code, role: 'admin', rank: '이사', permission_level: 90, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2024-01-01', work_type: '근무자' }, callerUser);

    const req1 = new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2024/01/01' } }),
    });
    expect((await POST(req1)).status).toBe(400);

    const req2 = new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2099-12-31' } }),
    });
    expect((await POST(req2)).status).toBe(400);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('4. 인사권한자의 정상 입사일 수정 시 200 반환 및 WORM 로그 기록', async () => {
    const callerUser = { uid: 'admin-1', company_code, role: 'admin', rank: '이사', permission_level: 90, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: callerUser, status: 200 });
    const { batchCommitMock } = setupMockDb({ company_code, branch: '본사', join_date: '2024-01-01', work_type: '근무자' }, callerUser);

    const req = new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-uid-1', updates: { join_date: '2023-05-10' } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code,
        targetModule: 'Users.join_date',
        targetId: 'target-uid-1',
        changesBefore: { join_date: '2024-01-01' },
        changesAfter: { join_date: '2023-05-10' },
      })
    );
  });
});
