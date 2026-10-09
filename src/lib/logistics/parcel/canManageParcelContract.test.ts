import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import {
  canManageParcelContract,
  canViewParcelContracts,
} from './canManageParcelContract';

describe('canManageParcelContract & canViewParcelContracts', () => {
  const fakeDb = {} as any;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('master 및 admin 역할은 관리 및 조회 모두 허용', async () => {
    expect(canManageParcelContract({ role: 'master' })).toBe(true);
    expect(await canViewParcelContracts({ uid: 'u1', company_code: 'COMP_A', userData: { role: 'master' } }, fakeDb)).toBe(true);
    expect(canManageParcelContract({ role: 'admin' })).toBe(true);
    expect(await canViewParcelContracts({ uid: 'u2', company_code: 'COMP_A', userData: { role: 'admin' } }, fakeDb)).toBe(true);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('custom_permissions.canManageSettings === true인 직원은 관리 및 조회 모두 허용', async () => {
    const user = {
      role: 'staff',
      custom_permissions: { canManageSettings: true },
    };
    expect(canManageParcelContract(user)).toBe(true);
    expect(await canViewParcelContracts({ uid: 'u3', company_code: 'COMP_A', userData: user }, fakeDb)).toBe(true);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('필수 조건: 최상위 userData.canManageSettings만 true인 사용자는 관리 불가 (403 대상)', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const userWithTopLevelOnly = {
      role: 'staff',
      canManageSettings: true,
      custom_permissions: { canManageSettings: false },
    };
    expect(canManageParcelContract(userWithTopLevelOnly)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u4', company_code: 'COMP_A', userData: userWithTopLevelOnly }, fakeDb)).toBe(false);

    const userWithNoCustomPerm = {
      role: 'staff',
      canManageSettings: true,
    };
    expect(canManageParcelContract(userWithNoCustomPerm)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u5', company_code: 'COMP_A', userData: userWithNoCustomPerm }, fakeDb)).toBe(false);
  });

  it('canManageWarehouse만 가진 직원은 조회 허용(200), 관리는 불허(403)', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);
    const warehouseUser = {
      role: 'staff',
      custom_permissions: {},
    };
    expect(canManageParcelContract(warehouseUser)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u_wh', company_code: 'COMP_A', userData: warehouseUser }, fakeDb)).toBe(true);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('u_wh', 'COMP_A', 'canManageWarehouse', fakeDb);
  });

  it('viewer 역할은 canManageWarehouse가 true여도 조회 불가 (false)', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);
    const viewerWithWarehouse = {
      role: 'viewer',
      custom_permissions: {},
    };
    expect(canManageParcelContract(viewerWithWarehouse)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u_v', company_code: 'COMP_A', userData: viewerWithWarehouse }, fakeDb)).toBe(false);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });

  it('권한 없는 일반 직원은 관리 및 조회 모두 불허', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const normalUser = {
      role: 'staff',
      custom_permissions: {},
    };
    expect(canManageParcelContract(normalUser)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u_n', company_code: 'COMP_A', userData: normalUser }, fakeDb)).toBe(false);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('u_n', 'COMP_A', 'canManageWarehouse', fakeDb);
  });

  it('checkWritePermission 에러 시 안전하게 false 반환', async () => {
    mocks.checkWritePermission.mockRejectedValue(new Error('DB connection failed'));
    const staffUser = { role: 'staff', custom_permissions: {} };
    expect(await canViewParcelContracts({ uid: 'u_err', company_code: 'COMP_A', userData: staffUser }, fakeDb)).toBe(false);
  });

  it('잘못된 입력(null, undefined, 배열, 빈 객체)은 false 반환', async () => {
    expect(canManageParcelContract(null)).toBe(false);
    expect(await canViewParcelContracts(null as any, fakeDb)).toBe(false);
    expect(canManageParcelContract(undefined)).toBe(false);
    expect(await canViewParcelContracts(undefined as any, fakeDb)).toBe(false);
    expect(canManageParcelContract([])).toBe(false);
    expect(await canViewParcelContracts([] as any, fakeDb)).toBe(false);
    expect(canManageParcelContract({})).toBe(false);
    expect(await canViewParcelContracts({} as any, fakeDb)).toBe(false);
    expect(await canViewParcelContracts({ uid: 'u', company_code: 'c', userData: null }, fakeDb)).toBe(false);
  });
});
