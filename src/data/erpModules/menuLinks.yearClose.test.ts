import { describe, it, expect } from 'vitest';
import { getErpModules } from '../erpModules';
import { getErpCategories } from './categories';
import { resolveItemAccess } from './menuAccess';
import { isSubItemActive, findActiveCategory } from './activeCategory';
import type { CategoryItem, ErpModuleDef } from './types';

describe('FYC-3 yearClose menu links', () => {
  const dummyT = (key: string) => key;
  const alwaysEnabled = () => true;

  it('verifies /finance/year-close exists exactly once in erpModules definitions', () => {
    const modules = getErpModules(dummyT, alwaysEnabled);
    const allItems = modules.flatMap((m) => m.groups.flatMap((g) => g.items));
    const items = allItems.filter((i) => i.href === '/finance/year-close');

    expect(items).toHaveLength(1);
    expect(items[0].key).toBe('year-close');
  });

  it('verifies year-close belongs to finance module and fin-group-1', () => {
    const modules = getErpModules(dummyT, alwaysEnabled);
    const finModule = modules.find((m) => m.key === 'finance');
    expect(finModule).toBeDefined();

    const group = finModule?.groups.find((g) => g.key === 'fin-group-1');
    expect(group).toBeDefined();
    const item = group?.items.find((i) => i.key === 'year-close');
    expect(item).toBeDefined();
    expect(item?.href).toBe('/finance/year-close');
  });

  it('verifies year-close is categorized into cat-finance entries group', () => {
    const categories = getErpCategories(dummyT, alwaysEnabled);
    const finCat = categories.find((c) => c.key === 'cat-finance');
    expect(finCat).toBeDefined();

    const entriesGroup = finCat?.groups.find((g) => g.key === 'entries');
    expect(entriesGroup).toBeDefined();
    const item = entriesGroup?.items.find((i) => i.key === 'year-close');
    expect(item).toBeDefined();
    expect(item?.href).toBe('/finance/year-close');
  });

  it('verifies isSubItemActive and findActiveCategory for /finance/year-close', () => {
    expect(isSubItemActive('/finance/year-close', '/finance/year-close', null)).toBe(true);

    const categories = getErpCategories(dummyT, alwaysEnabled);
    const active = findActiveCategory(categories, '/finance/year-close', null);
    expect(active).not.toBeNull();
    expect(active?.categoryKey).toBe('cat-finance');
    expect(active?.groupKey).toBe('entries');
    expect(active?.item?.key).toBe('year-close');
  });

  it('verifies menuAccess: unlocked when canViewFinance is true', () => {
    const modulesByKey: Record<string, ErpModuleDef> = {
      finance: {
        key: 'finance',
        label: '재무',
        enabled: true,
        permissionKey: 'canViewFinance',
      } as ErpModuleDef,
    };

    const targetItem: CategoryItem = {
      key: 'year-close',
      href: '/finance/year-close',
      label: '연말 결산',
      sources: [{ module: 'finance', itemKey: 'year-close' }],
    };

    const permitted = resolveItemAccess(targetItem, {
      modulesByKey,
      globalMenus: {},
      appUser: { role: 'staff' },
      hasPermission: (_u, perm) => perm === 'canViewFinance',
    });
    expect(permitted.hidden).toBe(false);
    expect(permitted.lock).toBeNull();

    const denied = resolveItemAccess(targetItem, {
      modulesByKey,
      globalMenus: {},
      appUser: { role: 'staff' },
      hasPermission: () => false,
    });
    expect(denied.hidden).toBe(false);
    expect(denied.lock).toBe('permission');
  });
});
