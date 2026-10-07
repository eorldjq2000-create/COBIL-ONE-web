import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    checkViewPermission: mocks.checkViewPermission,
  };
});
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), delete: vi.fn(() => 'delete-field') },
}));
vi.mock('./staffUpdateExecutor', () => ({
  executeStaffUpdate: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from './route';
import { executeStaffUpdate } from './staffUpdateExecutor';

describe('/api/hr/staff route permission tests', () => {
  const company_code = 'COMP-A';
  const postReq = (targetUid: string, updates: any) =>
    new NextRequest('http://localhost:3000/api/hr/staff', {
      method: 'POST',
      body: JSON.stringify({ targetUid, updates }),
    });

  const setupMockDb = (targetData: any, callerData: any) => {
    const batchUpdateMock = vi.fn();
    const batchCommitMock = vi.fn().mockResolvedValue(undefined);
    const targetDocRef: any = {
      id: 'target-uid-1',
      get: vi.fn(),
    };
    targetDocRef.get.mockResolvedValue({
      exists: true,
      data: () => ({ company_code, branch: '본사', rank: '사원', ...targetData }),
      ref: targetDocRef,
    });
    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((docId: string) => {
              if (docId === 'target-uid-1') return targetDocRef;
              if (docId === callerData?.uid) return { get: vi.fn().mockResolvedValue({ exists: true, data: () => callerData }) };
              return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code, ...targetData }) }) };
            }),
            where: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ docs: [] }),
          };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ rankPermissionMatrix: null }) }),
              collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })), where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ forEach: vi.fn() }) })),
            })),
          };
        }
        return {};
      }),
      batch: vi.fn(() => ({ update: batchUpdateMock, commit: batchCommitMock })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    return { batchCommitMock, batchUpdateMock };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 권한표만 canViewHR true (판정 목 true, 개인 없음) → 403 + 쓰기 0회', async () => {
    const callerUser = { uid: 'staff-caller', company_code, role: 'staff', rank: '부장', branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-caller', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(true);
    const { batchCommitMock } = setupMockDb({ rank: '사원', work_type: '근무자' }, callerUser);

    const res = await POST(postReq('target-uid-1', { rank: '대리' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('1-1. 개인 canViewHR true (custom_permissions: { canViewHR: true }) → 허용 (200) 및 executeStaffUpdate 1회', async () => {
    const callerUser = { uid: 'staff-caller', company_code, role: 'staff', rank: '부장', branch: '본사', custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true } };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-caller', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(true);
    setupMockDb({ rank: '사원', work_type: '근무자' }, callerUser);

    const res = await POST(postReq('target-uid-1', { rank: '대리' }));
    expect(res.status).toBe(200);
    expect(executeStaffUpdate).toHaveBeenCalledTimes(1);
  });

  it('2. 판정 false·개인 없음 → 403 + 쓰기 0회', async () => {
    const callerUser = { uid: 'staff-caller', company_code, role: 'staff', rank: '사원', branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-caller', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(false);
    const { batchCommitMock } = setupMockDb({ rank: '사원' }, callerUser);

    const res = await POST(postReq('target-uid-1', { rank: '대리' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });

  it('3. permission_level: 80 만 있고 판정 false·개인 없음 → 403 + 쓰기 0회 (옛 우회 제거)', async () => {
    const callerUser = { uid: 'staff-caller', company_code, role: 'staff', rank: '사원', permission_level: 80, branch: '본사' };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-caller', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(false);
    const { batchCommitMock } = setupMockDb({ rank: '사원' }, callerUser);

    const res = await POST(postReq('target-uid-1', { rank: '대리' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('HR 관리 권한이 없습니다.');
    expect(executeStaffUpdate).toHaveBeenCalledTimes(0);
    expect(batchCommitMock).toHaveBeenCalledTimes(0);
  });
});
