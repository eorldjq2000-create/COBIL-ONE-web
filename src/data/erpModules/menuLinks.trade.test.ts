import { describe, it, expect } from 'vitest';
import { getErpModules } from '../erpModules';
import { getErpCategories } from './categories';
import { resolveItemAccess } from './menuAccess';
import { findActiveCategory } from './activeCategory';
import { MENU_ITEM_FEATURE } from '@/lib/subscription/featureAccess';
import type { ErpModuleDef } from './types';

describe('T-7c trade document menu links', () => {
  const dummyT = (key: string) => key;
  const allOn = () => true;

  it('registers trade-docs and trade-lc exactly once in scm-group-3, before the old trade widget', () => {
    const scm = getErpModules(dummyT, allOn).find(m => m.key === 'scm');
    const group = scm!.groups.find(g => g.key === 'scm-group-3')!;
    const keys = group.items.map(i => i.key);
    expect(keys.indexOf('trade-docs')).toBe(keys.indexOf('trade') - 2);
    expect(keys.indexOf('trade-lc')).toBe(keys.indexOf('trade') - 1);
    const all = getErpModules(dummyT, allOn).flatMap(m => m.groups.flatMap(g => g.items));
    expect(all.filter(i => i.href === '/orders/trade-docs')).toHaveLength(1);
    expect(all.filter(i => i.href === '/orders/trade-docs/lc')).toHaveLength(1);
  });

  it('places both in the trade category group with the trade feature mapping', () => {
    const cats = getErpCategories(dummyT, allOn);
    const trade = cats.find(c => c.key === 'cat-sales-purchase')!.groups.find(g => g.key === 'trade')!;
    expect(trade.items.map(i => i.key)).toEqual(['trade-docs', 'trade-lc', 'trade', 'trade-imports']);
    expect(trade.items[0].href).toBe('/orders/trade-docs');
    expect(trade.items[1].href).toBe('/orders/trade-docs/lc');
    expect(MENU_ITEM_FEATURE['scm.trade-docs']).toBe('trade');
    expect(MENU_ITEM_FEATURE['scm.trade-lc']).toBe('trade');
  });

  it('highlights the matching item for list, detail and LC paths', () => {
    const cats = getErpCategories(dummyT, allOn);
    expect(findActiveCategory(cats, '/orders/trade-docs')?.item?.key).toBe('trade-docs');
    expect(findActiveCategory(cats, '/orders/trade-docs/lc')?.item?.key).toBe('trade-lc');
    expect(findActiveCategory(cats, '/orders/trade-docs/abc123')?.groupKey).toBe('trade');
  });

  it('unlocks with sales module only (trade feature), locks without billing, hides on kill switch', () => {
    const item = getErpCategories(dummyT, allOn).flatMap(c => c.groups.flatMap(g => g.items)).find(i => i.key === 'trade-lc')!;
    const modules = (salesOn: boolean, scmOn: boolean): Record<string, ErpModuleDef> => ({
      scm: { key: 'scm', label: 'SCM', enabled: scmOn, permissionKey: 'canViewLogistics' } as ErpModuleDef,
      sales: { key: 'sales', label: 'Sales', enabled: salesOn, permissionKey: 'canViewSales' } as ErpModuleDef,
    });
    const ctx = (mods: Record<string, ErpModuleDef>, globalMenus: Record<string, boolean> = {}) => ({
      modulesByKey: mods, globalMenus, appUser: { role: 'staff' }, hasPermission: () => true,
    });
    expect(resolveItemAccess(item, ctx(modules(true, false)))).toEqual({ hidden: false, lock: null });
    expect(resolveItemAccess(item, ctx(modules(false, false))).lock).toBe('billing');
    expect(resolveItemAccess(item, ctx(modules(true, true), { 'scm_trade-lc': false })).hidden).toBe(true);
  });
});
