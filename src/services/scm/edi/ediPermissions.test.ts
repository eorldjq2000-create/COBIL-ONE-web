import { describe, it, expect } from 'vitest';
import {
  canEdiSettings,
  canEdiConfirm,
  canEdiShip,
  canEdiView,
} from './ediPermissions';

describe('ediPermissions', () => {
  it('master and admin have all S, W, X, V permissions', () => {
    for (const role of ['master', 'admin']) {
      const user = { role, is_approved: true };
      expect(canEdiSettings(user)).toBe(true);
      expect(canEdiConfirm(user)).toBe(true);
      expect(canEdiShip(user)).toBe(true);
      expect(canEdiView(user)).toBe(true);
    }
  });

  it('viewer role is strictly rejected across S, W, X, V even with flags', () => {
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
    expect(canEdiConfirm(user)).toBe(false);
    expect(canEdiShip(user)).toBe(false);
    expect(canEdiView(user)).toBe(false);
  });

  it('staff with canWriteSales has W, X, V but not S', () => {
    const user = {
      role: 'staff',
      is_approved: true,
      custom_permissions: { canWriteSales: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(canEdiConfirm(user)).toBe(true);
    expect(canEdiShip(user)).toBe(true);
    expect(canEdiView(user)).toBe(true);
  });

  it('staff with canManageWarehouse has X, V but not S, W', () => {
    const user = {
      role: 'staff',
      is_approved: true,
      custom_permissions: { canManageWarehouse: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(canEdiConfirm(user)).toBe(false);
    expect(canEdiShip(user)).toBe(true);
    expect(canEdiView(user)).toBe(true);
  });

  it('staff with canViewSales has V only', () => {
    const user = {
      role: 'staff',
      is_approved: true,
      custom_permissions: { canViewSales: true },
    };
    expect(canEdiSettings(user)).toBe(false);
    expect(canEdiConfirm(user)).toBe(false);
    expect(canEdiShip(user)).toBe(false);
    expect(canEdiView(user)).toBe(true);
  });

  it('staff without permissions has none', () => {
    const user = { role: 'staff', is_approved: true, custom_permissions: {} };
    expect(canEdiSettings(user)).toBe(false);
    expect(canEdiConfirm(user)).toBe(false);
    expect(canEdiShip(user)).toBe(false);
    expect(canEdiView(user)).toBe(false);
  });

  it('unapproved user or null/undefined is rejected', () => {
    expect(canEdiSettings(null)).toBe(false);
    expect(canEdiConfirm(undefined)).toBe(false);
    expect(canEdiShip({ role: 'master', is_approved: false })).toBe(false);
    expect(canEdiView({ role: 'admin', is_approved: false })).toBe(false);
  });
});
