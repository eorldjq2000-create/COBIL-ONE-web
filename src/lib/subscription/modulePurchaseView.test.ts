import { describe, expect, it } from 'vitest';
import {
  nextMonthEnd,
  newlyEnabledLinks,
  ownedModuleIds,
  previewLinks,
  selectedModuleIds,
} from './modulePurchaseView';

describe('modulePurchaseView', () => {
  it('V1 extracts active or trial base module ids in MODULE_IDS order and handles null/undefined', () => {
    const input = {
      core: { status: 'ACTIVE' },
      sales: { status: 'TRIAL' },
      scm: { status: 'EXPIRED' },
      addon_bank: { status: 'ACTIVE' },
      hr: 'ACTIVE',
    };
    expect(ownedModuleIds(input)).toEqual(['core', 'sales', 'hr']);
    expect(ownedModuleIds(undefined)).toEqual([]);
    expect(ownedModuleIds(null)).toEqual([]);
  });

  it('V2 extracts selected module ids with core always included in MODULE_IDS order', () => {
    expect(selectedModuleIds({ scm: true, sales: 2, finance: false, addon_bank: true })).toEqual([
      'core',
      'scm',
      'sales',
    ]);
    expect(selectedModuleIds({})).toEqual(['core']);
  });

  it('V3 previews links that will enable and links requiring one more module', () => {
    const res = previewLinks(['core', 'sales'], ['core', 'sales', 'scm']);
    expect(res.willEnable.map((l) => l.id)).toEqual(['L1']);
    expect(res.oneMore.map((l) => [l.id, l.missing])).toEqual([
      ['L2', 'finance'],
      ['L3', 'approval'],
      ['L4', 'production'],
    ]);
  });

  it('V4 previewLinks when all are enabled or only core is selected', () => {
    const all = previewLinks(['core', 'sales', 'scm'], ['core', 'sales', 'scm']);
    expect(all.willEnable).toEqual([]);
    expect(all.oneMore.map((l) => l.id)).toEqual(['L2', 'L3', 'L4']);

    const coreOnly = previewLinks(['core'], ['core']);
    expect(coreOnly.willEnable).toEqual([]);
    expect(coreOnly.oneMore).toEqual([]);
  });

  it('V5 newlyEnabledLinks calculates links unlocked between before and after', () => {
    expect(newlyEnabledLinks(['core', 'scm'], ['core', 'scm', 'finance', 'sales'])).toEqual([
      'L1',
      'L2',
    ]);
    expect(newlyEnabledLinks(['core', 'sales'], ['core', 'sales'])).toEqual([]);
  });

  it('V6 nextMonthEnd computes correct month end minus one day with leap year & clamp handling', () => {
    expect(nextMonthEnd('2026-11-12')).toBe('2026-12-11');
    expect(nextMonthEnd('2027-01-31')).toBe('2027-02-27');
    expect(nextMonthEnd('2026-12-01')).toBe('2026-12-31');
    expect(nextMonthEnd('2028-01-30')).toBe('2028-02-28');
    expect(nextMonthEnd('2027-01-30')).toBe('2027-02-27');
  });
});
