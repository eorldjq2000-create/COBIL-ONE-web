import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getLeaveBalance: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/leave/leaveBalance.service', () => ({ getLeaveBalance: mocks.getLeaveBalance }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

describe('/api/hr/leave/balance', () => {
  const company_code = 'COMP-A';
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLeaveBalance.mockResolvedValue({ totalGranted: 15, used: 3, remaining: 12 });
  });

  const setupDb = (targetData: any = { company_code, branch: '본사' }) => {
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: Boolean(targetData), data: () => targetData }),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    return mockDb;
  };

  it('1. 본인 조회: HR 권한이 없어도 정상 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'me-1', userData: { company_code, branch: '본사' } });
    setupDb();
    const res = await GET(new NextRequest('http://localhost:3000/api/hr/leave/balance?uid=me-1'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ totalGranted: 15, used: 3, remaining: 12 });
  });

  it('2. 타인 조회: 권한표 true (checkViewPermission) -> 허용 200', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-1',
      userData: { company_code, role: 'staff', rank: '대리', branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(true);
    setupDb({ company_code, branch: '본사' });

    const res = await GET(new NextRequest('http://localhost:3000/api/hr/leave/balance?uid=target-1'));
    expect(res.status).toBe(200);
    expect(mocks.checkViewPermission).toHaveBeenCalledWith('caller-1', company_code, 'canViewHR', expect.anything(), expect.anything());
  });

  it('3. 타인 조회: false / 개인 없음 -> 403 차단', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-2',
      userData: { company_code, role: 'staff', rank: '사원', branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(false);
    setupDb({ company_code, branch: '본사' });

    const res = await GET(new NextRequest('http://localhost:3000/api/hr/leave/balance?uid=target-1'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('HR 관리 권한이 없습니다.');
  });

  it('4. 타인 조회: permission_level 80/90만 설정된 레거시 사용자 -> 403 차단', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-3',
      userData: { company_code, role: 'staff', rank: '부장', permission_level: 90, branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(false);
    setupDb({ company_code, branch: '본사' });

    const res = await GET(new NextRequest('http://localhost:3000/api/hr/leave/balance?uid=target-1'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('HR 관리 권한이 없습니다.');
  });
});
