import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  return {
    checkWritePermission: vi.fn(),
  };
});

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { requireWarehouseWrite } from './requireWarehouseWrite';

describe('requireWarehouseWrite', () => {
  const dummyDb = {} as any;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('role이 master인 경우 권한 검사를 거치지 않고 null을 반환한다', async () => {
    const auth = {
      uid: 'u-master',
      userData: { role: 'master', company_code: 'COMP-A' },
    };
    const res = await requireWarehouseWrite(auth, dummyDb);
    expect(res).toBeNull();
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('role이 admin인 경우 권한 검사를 거치지 않고 null을 반환한다', async () => {
    const auth = {
      uid: 'u-admin',
      userData: { role: 'admin', company_code: 'COMP-A' },
    };
    const res = await requireWarehouseWrite(auth, dummyDb);
    expect(res).toBeNull();
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('role이 user이고 canManageWarehouse 쓰기 권한이 있으면 null을 반환한다', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);
    const auth = {
      uid: 'u-user',
      userData: { role: 'user', company_code: 'COMP-A' },
    };
    const res = await requireWarehouseWrite(auth, dummyDb);
    expect(res).toBeNull();
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'u-user',
      'COMP-A',
      'canManageWarehouse',
      dummyDb
    );
  });

  it('role이 user이고 canManageWarehouse 쓰기 권한이 없으면 403 NextResponse를 반환한다', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const auth = {
      uid: 'u-user',
      userData: { role: 'user', company_code: 'COMP-A' },
    };
    const res = await requireWarehouseWrite(auth, dummyDb);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.error).toBe('물류 창고 관리 권한(canManageWarehouse)이 없습니다.');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'u-user',
      'COMP-A',
      'canManageWarehouse',
      dummyDb
    );
  });
});
