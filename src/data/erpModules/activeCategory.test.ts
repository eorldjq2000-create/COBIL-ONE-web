import { describe, it, expect } from 'vitest';
import { findActiveCategory, isSubItemActive } from './activeCategory';
import { getErpCategories } from './categories';

describe('activeCategory - findActiveCategory', () => {
  const translate = (key: string) => {
    const dict: Record<string, string> = {
      'cat.management': '경영',
      'cat.sales_purchase': '영업·구매',
      'cat.inventory': '재고·물류',
      'cat.production': '생산·품질',
      'cat.finance': '회계·세무',
      'cat.hr': '인사·급여',
      'mod.approval': '전자결재',
      'mod.collaboration': '팀 협업 워크스페이스',
      'catgroup.entries': '전표·장부',
      'catgroup.sales': '영업',
      'catgroup.inventory': '재고',
    };
    return dict[key] || key;
  };

  const categories = getErpCategories(translate as any, () => true);

  it('/warehouse/lists/abc → 재고·물류 분류 (가장 긴 접두사 매칭)', () => {
    const res = findActiveCategory(categories, '/warehouse/lists/abc', null);
    expect(res).not.toBeNull();
    expect(res?.categoryKey).toBe('cat-inventory');
    expect(res?.category.label).toBe('재고·물류');
  });

  it('/finance/journal-entries → 회계·세무·전표·장부 (정확 일치)', () => {
    const res = findActiveCategory(categories, '/finance/journal-entries', null);
    expect(res).not.toBeNull();
    expect(res?.categoryKey).toBe('cat-finance');
    expect(res?.category.label).toBe('회계·세무');
    expect(res?.groupKey).toBe('entries');
    expect(res?.group.label).toBe('전표·장부');
  });

  it('/sales?tab=orders 정확 일치', () => {
    const res = findActiveCategory(categories, '/sales', 'orders');
    expect(res).not.toBeNull();
    expect(res?.categoryKey).toBe('cat-sales-purchase');
    expect(res?.groupKey).toBe('sales');
  });

  it('무관 경로 → null', () => {
    const res1 = findActiveCategory(categories, '/settings', null);
    expect(res1).toBeNull();

    const res2 = findActiveCategory(categories, '/unknown/deep/path', null);
    expect(res2).toBeNull();
  });

  it('isSubItemActive 단독 동작 검증', () => {
    expect(isSubItemActive('/finance/journal-entries', '/finance/journal-entries', null)).toBe(true);
    expect(isSubItemActive('/sales?tab=orders', '/sales', 'orders')).toBe(true);
    expect(isSubItemActive('/sales?tab=orders', '/sales', 'quotes')).toBe(false);
    expect(isSubItemActive('/scm?tab=pipeline', '/orders/pipeline', null)).toBe(true);
  });

  it('/sales/orders/123 → 영업 그룹의 orders 항목', () => {
    const res = findActiveCategory(categories, '/sales/orders/123', null);
    expect(res).not.toBeNull();
    expect(res?.categoryKey).toBe('cat-sales-purchase');
    expect(res?.groupKey).toBe('sales');
    expect(res?.item?.key).toBe('orders');
  });

  it('/hr/staff/9 → hr 인사 그룹', () => {
    const res = findActiveCategory(categories, '/hr/staff/9', null);
    expect(res).not.toBeNull();
    expect(res?.categoryKey).toBe('cat-hr');
    expect(res?.groupKey).toBe('personnel');
    expect(res?.item?.key).toBe('staff');
  });
});
