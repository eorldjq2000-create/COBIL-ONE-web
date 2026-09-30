import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppUserData } from '@/lib/api-auth';

const mocks = vi.hoisted(() => ({
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { qmsDenied } from './qmsPermission';

describe('qmsDenied permission helper', () => {
  const dummyDb = { mock: 'db' };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue(dummyDb);
  });

  describe('view mode', () => {
    it('view 거부: 권한 없으면 403 반환', async () => {
      mocks.checkViewPermission.mockResolvedValue(false);
      const user: AppUserData = { uid: 'u-1', company_code: 'COMP-A', role: 'staff' };
      const res = await qmsDenied('u-1', user, 'view');
      expect(res).not.toBeNull();
      expect(res?.status).toBe(403);
      const json = await res?.json();
      expect(json).toEqual({ error: '품질 권한이 없습니다.' });
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('u-1', 'COMP-A', 'canViewProduction', dummyDb, user);
    });

    it('view 허용: 권한 있으면 null 반환', async () => {
      mocks.checkViewPermission.mockResolvedValue(true);
      const user: AppUserData = { uid: 'u-1', company_code: 'COMP-A', role: 'staff' };
      const res = await qmsDenied('u-1', user, 'view');
      expect(res).toBeNull();
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('u-1', 'COMP-A', 'canViewProduction', dummyDb, user);
    });
  });

  describe('write mode', () => {
    it('write master 통과: role이 master이면 권한 조회 0회로 통과(null)', async () => {
      const user: AppUserData = { uid: 'u-admin', company_code: 'COMP-A', role: 'master' };
      const res = await qmsDenied('u-admin', user, 'write');
      expect(res).toBeNull();
      expect(mocks.checkWritePermission).toHaveBeenCalledTimes(0);
    });

    it('write staff 거부: 쓰기 권한 없으면 403 반환', async () => {
      mocks.checkWritePermission.mockResolvedValue(false);
      const user: AppUserData = { uid: 'u-staff', company_code: 'COMP-A', role: 'staff' };
      const res = await qmsDenied('u-staff', user, 'write');
      expect(res).not.toBeNull();
      expect(res?.status).toBe(403);
      const json = await res?.json();
      expect(json).toEqual({ error: '품질 권한이 없습니다.' });
      expect(mocks.checkWritePermission).toHaveBeenCalledWith('u-staff', 'COMP-A', 'canWriteProduction', dummyDb);
    });

    it('staff 쓰기권한 허용: 쓰기 권한 있으면 null 반환', async () => {
      mocks.checkWritePermission.mockResolvedValue(true);
      const user: AppUserData = { uid: 'u-staff', company_code: 'COMP-A', role: 'staff' };
      const res = await qmsDenied('u-staff', user, 'write');
      expect(res).toBeNull();
      expect(mocks.checkWritePermission).toHaveBeenCalledWith('u-staff', 'COMP-A', 'canWriteProduction', dummyDb);
    });
  });
});
