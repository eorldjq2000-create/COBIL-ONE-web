import { describe, it, expect } from 'vitest';
import { resolveItemAccess } from './menuAccess';
import type { CategoryItem, ErpModuleDef } from './types';

describe('menuAccess feature mapping', () => {
  const purchaseItems: CategoryItem[] = [
    {
      key: 'purchase-orders',
      href: '/orders/purchase-orders',
      label: '발주 관리',
      sources: [{ module: 'scm', itemKey: 'purchase-orders' }],
    },
    {
      key: 'inbound',
      href: '/orders/inbound',
      label: '입고 관리',
      sources: [{ module: 'scm', itemKey: 'inbound' }],
    },
    {
      key: 'returns',
      href: '/orders/returns',
      label: '반품 관리',
      sources: [{ module: 'scm', itemKey: 'returns' }],
    },
  ];

  const qualityClaimsItem: CategoryItem = {
    key: 'quality-claims',
    href: '/orders/quality-claims',
    label: '클레임/반품 접수',
    sources: [{ module: 'scm', itemKey: 'quality-claims' }],
  };

  it('1. opens 3 purchase items when scm is disabled but sales is enabled', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      scm: {
        key: 'scm',
        label: '스마트 SCM & 물류',
        enabled: false,
        permissionKey: 'canViewLogistics',
      } as ErpModuleDef,
      sales: {
        key: 'sales',
        label: '영업 & 구매 사이클',
        enabled: true,
        permissionKey: 'canViewSales',
      } as ErpModuleDef,
    };

    const hasPermission = () => true;

    for (const item of purchaseItems) {
      const res = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: {},
        appUser: { role: 'staff' },
        hasPermission,
      });

      expect(res.hidden).toBe(false);
      expect(res.lock).toBeNull();
    }
  });

  it('2. locks purchase items with existing label when both scm and sales are disabled', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      scm: {
        key: 'scm',
        label: '스마트 SCM & 물류',
        enabled: false,
        permissionKey: 'canViewLogistics',
      } as ErpModuleDef,
      sales: {
        key: 'sales',
        label: '영업 & 구매 사이클',
        enabled: false,
        permissionKey: 'canViewSales',
      } as ErpModuleDef,
    };

    const hasPermission = () => true;

    for (const item of purchaseItems) {
      const res = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: {},
        appUser: { role: 'staff' },
        hasPermission,
      });

      expect(res.hidden).toBe(false);
      expect(res.lock).toBe('billing');
      expect(res.lockLabel).toBe('스마트 SCM & 물류');
    }
  });

  it('3. locks quality-claims when qms is not in sidebar and scm is disabled', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      scm: {
        key: 'scm',
        label: '스마트 SCM & 물류',
        enabled: false,
        permissionKey: 'canViewLogistics',
      } as ErpModuleDef,
      sales: {
        key: 'sales',
        label: '영업 & 구매 사이클',
        enabled: true,
        permissionKey: 'canViewSales',
      } as ErpModuleDef,
    };

    const res = resolveItemAccess(qualityClaimsItem, {
      modulesByKey,
      globalMenus: {},
      appUser: { role: 'staff' },
      hasPermission: () => true,
    });

    expect(res.hidden).toBe(false);
    expect(res.lock).toBe('billing');
    expect(res.lockLabel).toBe('스마트 SCM & 물류');
  });

  it('4. opens purchase items when scm is disabled, sales is enabled, user has canViewSales and lacks canViewLogistics', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      scm: {
        key: 'scm',
        label: '스마트 SCM & 물류',
        enabled: false,
        permissionKey: 'canViewLogistics',
      } as ErpModuleDef,
      sales: {
        key: 'sales',
        label: '영업 & 구매 사이클',
        enabled: true,
        permissionKey: 'canViewSales',
      } as ErpModuleDef,
    };

    const appUser = {
      role: 'staff',
      custom_permissions: {
        canViewSales: true,
        canViewLogistics: false,
      },
    };

    const hasPermission = (user: any, permKey: any) => Boolean(user?.custom_permissions?.[permKey]);

    for (const item of purchaseItems) {
      const res = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: {},
        appUser,
        hasPermission,
      });

      expect(res.hidden).toBe(false);
      expect(res.lock).toBeNull();
    }
  });
});
