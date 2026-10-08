import { describe, it, expect } from 'vitest';
import { getErpModules } from '../erpModules';
import { getErpCategories } from './categories';
import { resolveItemAccess } from './menuAccess';
import type { CategoryItem, ErpModuleDef } from './types';

describe('MENU1 - 4th priority screen menu links', () => {
  const dummyT = (key: string) => key;
  const alwaysEnabled = () => true;

  it('1. verifies all three hrefs exist exactly once in erpModules definitions', () => {
    const modules = getErpModules(dummyT, alwaysEnabled);
    const allItems = modules.flatMap(m => m.groups.flatMap(g => g.items));

    const fixedAssets = allItems.filter(i => i.href === '/finance/fixed-assets');
    expect(fixedAssets).toHaveLength(1);
    expect(fixedAssets[0].key).toBe('fixed-assets');

    const yearEnd = allItems.filter(i => i.href === '/hr/year-end');
    expect(yearEnd).toHaveLength(1);
    expect(yearEnd[0].key).toBe('year-end');

    const purchaseReq = allItems.filter(i => i.href === '/orders/request');
    expect(purchaseReq).toHaveLength(1);
    expect(purchaseReq[0].key).toBe('purchase-request');
  });

  it('2. verifies each item belongs to the expected module and group', () => {
    const modules = getErpModules(dummyT, alwaysEnabled);

    // Finance: fixed-assets after budget in fin-group-4
    const finModule = modules.find(m => m.key === 'finance');
    expect(finModule).toBeDefined();
    const finGroup = finModule!.groups.find(g => g.items.some(i => i.key === 'fixed-assets'));
    expect(finGroup).toBeDefined();
    expect(finGroup!.key).toBe('fin-group-4');
    const budgetIdx = finGroup!.items.findIndex(i => i.key === 'budget');
    const fixedIdx = finGroup!.items.findIndex(i => i.key === 'fixed-assets');
    expect(budgetIdx).toBeGreaterThanOrEqual(0);
    expect(fixedIdx).toBe(budgetIdx + 1);

    // HR: year-end after insurances in hr-group-2
    const hrModule = modules.find(m => m.key === 'hr');
    expect(hrModule).toBeDefined();
    const hrGroup = hrModule!.groups.find(g => g.items.some(i => i.key === 'year-end'));
    expect(hrGroup).toBeDefined();
    expect(hrGroup!.key).toBe('hr-group-2');
    const insIdx = hrGroup!.items.findIndex(i => i.key === 'insurances');
    const yearIdx = hrGroup!.items.findIndex(i => i.key === 'year-end');
    expect(insIdx).toBeGreaterThanOrEqual(0);
    expect(yearIdx).toBe(insIdx + 1);

    // SCM: purchase-request before purchase-orders in scm-group-1
    const scmModule = modules.find(m => m.key === 'scm');
    expect(scmModule).toBeDefined();
    const scmGroup = scmModule!.groups.find(g => g.items.some(i => i.key === 'purchase-request'));
    expect(scmGroup).toBeDefined();
    expect(scmGroup!.key).toBe('scm-group-1');
    const poIdx = scmGroup!.items.findIndex(i => i.key === 'purchase-orders');
    const prIdx = scmGroup!.items.findIndex(i => i.key === 'purchase-request');
    expect(poIdx).toBeGreaterThanOrEqual(0);
    expect(prIdx).toBe(poIdx - 1);
  });

  it('3. verifies menuAccess permissions: visible/unlocked when permitted, locked when not', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      finance: {
        key: 'finance',
        label: '스마트 회계 & 세무',
        enabled: true,
        permissionKey: 'canViewAccounting',
      } as ErpModuleDef,
      hr: {
        key: 'hr',
        label: '인사 마스터 & 급여대장',
        enabled: true,
        permissionKey: 'canViewHR',
      } as ErpModuleDef,
      scm: {
        key: 'scm',
        label: '스마트 SCM & 물류',
        enabled: true,
        permissionKey: 'canViewLogistics',
      } as ErpModuleDef,
    };

    const targetItems: { item: CategoryItem; permission: string }[] = [
      {
        item: {
          key: 'fixed-assets',
          href: '/finance/fixed-assets',
          label: '고정자산 대장',
          sources: [{ module: 'finance', itemKey: 'fixed-assets' }],
        },
        permission: 'canViewAccounting',
      },
      {
        item: {
          key: 'year-end',
          href: '/hr/year-end',
          label: '연말정산',
          sources: [{ module: 'hr', itemKey: 'year-end' }],
        },
        permission: 'canViewHR',
      },
      {
        item: {
          key: 'purchase-request',
          href: '/orders/request',
          label: '구매요청서',
          sources: [{ module: 'scm', itemKey: 'purchase-request' }],
        },
        permission: 'canViewLogistics',
      },
    ];

    for (const { item, permission } of targetItems) {
      // User with permission: unlocked
      const accessAllowed = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: {},
        appUser: { role: 'staff' },
        hasPermission: (_user, perm) => perm === permission,
      });
      expect(accessAllowed.hidden).toBe(false);
      expect(accessAllowed.lock).toBeNull();

      // User without permission: permission locked
      const accessDenied = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: {},
        appUser: { role: 'staff' },
        hasPermission: () => false,
      });
      expect(accessDenied.hidden).toBe(false);
      expect(accessDenied.lock).toBe('permission');
      expect(accessDenied.lockLabel).toBe(item.label);

      // Killswitched via globalMenus: hidden
      const src = item.sources![0];
      const killswitched = resolveItemAccess(item, {
        modulesByKey,
        globalMenus: { [`${src.module}_${src.itemKey}`]: false },
        appUser: { role: 'staff' },
        hasPermission: () => true,
      });
      expect(killswitched.hidden).toBe(true);
    }
  });

  it('4. verifies categories sidebar tree contains all three items in expected categories and groups', () => {
    const categories = getErpCategories(dummyT, alwaysEnabled);

    // Finance: fixed-assets in cat-finance > expenses group
    const finCat = categories.find(c => c.key === 'cat-finance');
    expect(finCat).toBeDefined();
    const expGroup = finCat!.groups.find(g => g.key === 'expenses');
    expect(expGroup).toBeDefined();
    const fixedAssetItem = expGroup!.items.find(i => i.key === 'fixed-assets');
    expect(fixedAssetItem).toBeDefined();
    expect(fixedAssetItem!.href).toBe('/finance/fixed-assets');

    // HR: year-end in cat-hr > payroll group
    const hrCat = categories.find(c => c.key === 'cat-hr');
    expect(hrCat).toBeDefined();
    const payrollGroup = hrCat!.groups.find(g => g.key === 'payroll');
    expect(payrollGroup).toBeDefined();
    const yearEndItem = payrollGroup!.items.find(i => i.key === 'year-end');
    expect(yearEndItem).toBeDefined();
    expect(yearEndItem!.href).toBe('/hr/year-end');

    // SCM: purchase-request in cat-sales-purchase > purchase group
    const scmCat = categories.find(c => c.key === 'cat-sales-purchase');
    expect(scmCat).toBeDefined();
    const purchaseGroup = scmCat!.groups.find(g => g.key === 'purchase');
    expect(purchaseGroup).toBeDefined();
    const prItem = purchaseGroup!.items.find(i => i.key === 'purchase-request');
    expect(prItem).toBeDefined();
    expect(prItem!.href).toBe('/orders/request');
  });
});
