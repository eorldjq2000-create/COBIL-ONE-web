import { describe, expect, it } from 'vitest';
import {
  canManageParcelContract,
  canViewParcelContracts,
} from './canManageParcelContract';

describe('canManageParcelContract & canViewParcelContracts', () => {
  it('master 및 admin 역할은 관리 및 조회 모두 허용', () => {
    expect(canManageParcelContract({ role: 'master' })).toBe(true);
    expect(canViewParcelContracts({ role: 'master' })).toBe(true);
    expect(canManageParcelContract({ role: 'admin' })).toBe(true);
    expect(canViewParcelContracts({ role: 'admin' })).toBe(true);
  });

  it('custom_permissions.canManageSettings === true인 직원은 관리 및 조회 모두 허용', () => {
    const user = {
      role: 'staff',
      custom_permissions: { canManageSettings: true },
    };
    expect(canManageParcelContract(user)).toBe(true);
    expect(canViewParcelContracts(user)).toBe(true);
  });

  it('필수 조건: 최상위 userData.canManageSettings만 true인 사용자는 관리 불가 (403 대상)', () => {
    const userWithTopLevelOnly = {
      role: 'staff',
      canManageSettings: true,
      custom_permissions: { canManageSettings: false },
    };
    expect(canManageParcelContract(userWithTopLevelOnly)).toBe(false);
    expect(canViewParcelContracts(userWithTopLevelOnly)).toBe(false);

    const userWithNoCustomPerm = {
      role: 'staff',
      canManageSettings: true,
    };
    expect(canManageParcelContract(userWithNoCustomPerm)).toBe(false);
    expect(canViewParcelContracts(userWithNoCustomPerm)).toBe(false);
  });

  it('canManageWarehouse만 가진 직원은 조회 허용(200), 관리는 불허(403)', () => {
    const warehouseUser = {
      role: 'staff',
      custom_permissions: { canManageWarehouse: true },
    };
    expect(canManageParcelContract(warehouseUser)).toBe(false);
    expect(canViewParcelContracts(warehouseUser)).toBe(true);
  });

  it('viewer 역할은 canManageWarehouse가 true여도 조회 불가 (false)', () => {
    const viewerWithWarehouse = {
      role: 'viewer',
      custom_permissions: { canManageWarehouse: true },
    };
    expect(canManageParcelContract(viewerWithWarehouse)).toBe(false);
    expect(canViewParcelContracts(viewerWithWarehouse)).toBe(false);
  });

  it('권한 없는 일반 직원은 관리 및 조회 모두 불허', () => {
    const normalUser = {
      role: 'staff',
      custom_permissions: {},
    };
    expect(canManageParcelContract(normalUser)).toBe(false);
    expect(canViewParcelContracts(normalUser)).toBe(false);
  });

  it('잘못된 입력(null, undefined, 배열, 빈 객체)은 false 반환', () => {
    expect(canManageParcelContract(null)).toBe(false);
    expect(canViewParcelContracts(null)).toBe(false);
    expect(canManageParcelContract(undefined)).toBe(false);
    expect(canViewParcelContracts(undefined)).toBe(false);
    expect(canManageParcelContract([])).toBe(false);
    expect(canViewParcelContracts([])).toBe(false);
    expect(canManageParcelContract({})).toBe(false);
    expect(canViewParcelContracts({})).toBe(false);
  });
});
