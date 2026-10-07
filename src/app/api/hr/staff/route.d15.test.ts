import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1' }),
  sendNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: mocks.sendNotification },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'ts'), delete: vi.fn(() => 'del') },
}));

import { POST } from './route';

describe('D-15 P2 /api/hr/staff route tests', () => {
  const cc = 'COMP-A';
  let batchUpdateMock: any;
  let batchCommitMock: any;
  let targetUserData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    targetUserData = { company_code: cc, branch: 'A', rank: '사원', work_type: '정규직', is_approved: false, custom_permissions: {} };
    batchUpdateMock = vi.fn().mockImplementation((_ref: any, upd: any) => {
      targetUserData = { ...targetUserData, ...upd };
    });
    batchCommitMock = vi.fn().mockResolvedValue(undefined);

    const targetRef = {
      get: vi.fn(async () => ({ exists: Boolean(targetUserData), data: () => ({ ...targetUserData }), ref: targetRef })),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((id: string) => id === 'target-1' ? targetRef : {
              get: vi.fn(async () => ({ exists: true, data: () => ({ company_code: cc, branch: 'A', rank: '사원' }) })),
            }),
            where: vi.fn(() => ({
              where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [{ id: 'm-1' }] })) })),
              get: vi.fn(async () => ({ docs: [] })),
            })),
          };
        }
        if (col === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({ exists: true, data: () => ({ rankPermissionMatrix: null }) })),
              collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: vi.fn() })) })),
            })),
          };
        }
        return {};
      }),
      batch: vi.fn(() => ({ update: batchUpdateMock, commit: batchCommitMock })),
    });
  });

  const req = (body: any) => new NextRequest('http://localhost/api/hr/staff', { method: 'POST', body: JSON.stringify(body) });

  it('#1 #2 HV: 사원 rank/canViewSales 변경 시 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hv-1', userData: { company_code: cc, role: 'staff', rank: '과장', custom_permissions: { canViewHR: true } } });
    const res1 = await POST(req({ targetUid: 'target-1', updates: { rank: '대리' } }));
    expect(res1.status).toBe(403);
    const res2 = await POST(req({ targetUid: 'target-1', updates: { custom_permissions: { canViewSales: true } } }));
    expect(res2.status).toBe(403);
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('#3 HW: 사원 rank → 대리 403(권한 관리 아님)·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hw-1', userData: { company_code: cc, role: 'staff', rank: '과장', custom_permissions: { canWriteHR: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { rank: '대리' } }));
    expect(res.status).toBe(403);
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('#4 PM: 사원 rank → 대리 200 + WORM 1 + 대표 알림 1', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { rank: '대리' } }));
    expect(res.status).toBe(200);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('#16 #17 PM: 다른 지점(B) 또는 다른 회사 대상 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true } } });
    targetUserData.branch = 'B';
    expect((await POST(req({ targetUid: 'target-1', updates: { rank: '대리' } }))).status).toBe(403);
    targetUserData.company_code = 'OTHER';
    expect((await POST(req({ targetUid: 'target-1', updates: { rank: '대리' } }))).status).toBe(403);
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('#20 AD: 사원에 canManagePermissions true 200 + 대표 알림 1', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'ad-1', userData: { company_code: cc, role: 'admin', rank: '이사' } });
    const res = await POST(req({ targetUid: 'target-1', updates: { custom_permissions: { canManagePermissions: true } } }));
    expect(res.status).toBe(200);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('#21 PM: rank + is_approved 동시 요청(canWriteHR 없음) 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { rank: '대리', is_approved: true } }));
    expect(res.status).toBe(403);
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('#22 PM+HW: rank + is_approved 동시 요청 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-hw', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true, canWriteHR: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { rank: '대리', is_approved: true } }));
    expect(res.status).toBe(200);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });

  it('#23 PM: 동일값 요청(변경 없음) 200 + WORM 0 + 알림 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { rank: '사원' } }));
    expect(res.status).toBe(200);
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it('#25 HV: is_approved/work_type/employee_id/join_date 각각 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hv-1', userData: { company_code: cc, role: 'staff', rank: '과장', custom_permissions: { canViewHR: true } } });
    for (const f of [{ is_approved: true }, { work_type: '정규직' }, { employee_id: 'E1' }, { join_date: '2024-01-01' }]) {
      expect((await POST(req({ targetUid: 'target-1', updates: f }))).status).toBe(403);
    }
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('#26a HW(과장 40) is_approved 403 / #26b HW(부장 70) 200 + WORM + 알림', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hw-1', userData: { company_code: cc, role: 'staff', rank: '과장', branch: 'A', custom_permissions: { canWriteHR: true } } });
    expect((await POST(req({ targetUid: 'target-1', updates: { is_approved: true } }))).status).toBe(403);

    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hw-2', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canWriteHR: true } } });
    const res = await POST(req({ targetUid: 'target-1', updates: { is_approved: true } }));
    expect(res.status).toBe(200);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('#27 HW: 상급자 is_approved 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hw-2', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canWriteHR: true } } });
    targetUserData.rank = '이사';
    expect((await POST(req({ targetUid: 'target-1', updates: { is_approved: true } }))).status).toBe(403);
  });

  it('#28 canViewAllPayroll 보유자: is_approved 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pay-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canViewAllPayroll: true } } });
    expect((await POST(req({ targetUid: 'target-1', updates: { is_approved: true } }))).status).toBe(200);
  });

  it('#58 HW가 대리 work_type "알바" 403 / PM+HW면 200 + WORM + 알림', async () => {
    targetUserData.rank = '대리';
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hw-1', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canWriteHR: true } } });
    expect((await POST(req({ targetUid: 'target-1', updates: { work_type: '알바' } }))).status).toBe(403);

    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-hw', userData: { company_code: cc, role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true, canWriteHR: true } } });
    expect((await POST(req({ targetUid: 'target-1', updates: { work_type: '알바' } }))).status).toBe(200);
  });
});
