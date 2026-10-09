import { describe, it, expect, vi } from 'vitest';
import {
  canEdiSettings,
  canEdiConfirm,
  canEdiShip,
  canEdiView,
} from './ediPermissions';

let currentPermissions: Record<string, boolean> = {};

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(async (_uid: string, _cc: string, moduleKey: string) => {
    return currentPermissions[moduleKey] === true;
  }),
  checkViewPermission: vi.fn(async (_uid: string, _cc: string, key: string) => {
    return currentPermissions[key] === true;
  }),
}));

const mockDb = {} as any;

describe('ediPermissions', () => {
  it('master and admin have all S, W, X, V permissions', async () => {
    for (const role of ['master', 'admin']) {
      const user = { role, is_approved: true };
      expect(canEdiSettings(user)).toBe(true);
      expect(await canEdiConfirm(user, mockDb)).toBe(true);
      expect(await canEdiShip(user, mockDb)).toBe(true);
      expect(await canEdiView(user, mockDb)).toBe(true);
    }
  });

  it('viewer role is strictly rejected across S, W, X, V even with flags', async () => {
    currentPermissions = {
      canWriteSales: true,
      canManageWarehouse: true,
      canViewSales: true,
    };
    const user = {
      role: 'viewer',
      is_approved: true,
      custom_permissions: {
        canWriteSales: true,
        canManageWarehouse: true,
        canViewSales: true,
      },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(await canEdiConfirm(user, mockDb)).toBe(false);
    expect(await canEdiShip(user, mockDb)).toBe(false);
    expect(await canEdiView(user, mockDb)).toBe(false);
  });

  it('staff with canWriteSales has W, X, V but not S', async () => {
    currentPermissions = { canWriteSales: true };
    const user = {
      uid: 'u-staff',
      company_code: 'COMP_A',
      role: 'staff',
      is_approved: true,
      custom_permissions: { canWriteSales: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(await canEdiConfirm(user, mockDb)).toBe(true);
    expect(await canEdiShip(user, mockDb)).toBe(true);
    expect(await canEdiView(user, mockDb)).toBe(true);
  });

  it('staff with canManageWarehouse has X, V but not S, W', async () => {
    currentPermissions = { canManageWarehouse: true };
    const user = {
      uid: 'u-staff',
      company_code: 'COMP_A',
      role: 'staff',
      is_approved: true,
      custom_permissions: { canManageWarehouse: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(await canEdiConfirm(user, mockDb)).toBe(false);
    expect(await canEdiShip(user, mockDb)).toBe(true);
    expect(await canEdiView(user, mockDb)).toBe(true);
  });

  it('staff with canViewSales has V only', async () => {
    currentPermissions = { canViewSales: true };
    const user = {
      uid: 'u-staff',
      company_code: 'COMP_A',
      role: 'staff',
      is_approved: true,
      custom_permissions: { canViewSales: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(await canEdiConfirm(user, mockDb)).toBe(false);
    expect(await canEdiShip(user, mockDb)).toBe(false);
    expect(await canEdiView(user, mockDb)).toBe(true);
  });

  it('staff without permissions has none', async () => {
    currentPermissions = {};
    const user = { uid: 'u-staff', company_code: 'COMP_A', role: 'staff', is_approved: true, custom_permissions: {} };
    expect(canEdiSettings(user)).toBe(false);
    expect(await canEdiConfirm(user, mockDb)).toBe(false);
    expect(await canEdiShip(user, mockDb)).toBe(false);
    expect(await canEdiView(user, mockDb)).toBe(false);
  });

  it('unapproved user or null/undefined is rejected', async () => {
    expect(canEdiSettings(null)).toBe(false);
    expect(await canEdiConfirm(undefined, mockDb)).toBe(false);
    expect(await canEdiShip({ role: 'master', is_approved: false }, mockDb)).toBe(false);
    expect(await canEdiView({ role: 'admin', is_approved: false }, mockDb)).toBe(false);
  });
});
