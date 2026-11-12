import { describe, it, expect } from 'vitest';
import { MODULE_IDS } from './moduleCatalog';
import { ALL_W4_MODULE_IDS } from '@/server/modules/catalog';
import {
  SALES_MODULE_W4,
  ALWAYS_ON_W4,
  MODULE_LINKS,
  linkW4Modules,
  LinkId,
} from './moduleLinks';

describe('moduleLinks', () => {
  it('M1: linkW4Modules(L1) returns sorted W4 modules', () => {
    expect(linkW4Modules('L1')).toEqual(['L', 'P', 'S', 'T', 'U']);
  });

  it('M2: linkW4Modules(L2) returns sorted W4 modules', () => {
    expect(linkW4Modules('L2')).toEqual(['F', 'L', 'T']);
  });

  it('M3: linkW4Modules(L3) returns sorted W4 modules', () => {
    expect(linkW4Modules('L3')).toEqual(['A', 'P', 'S', 'U']);
  });

  it('M4: linkW4Modules(L4) returns sorted W4 modules', () => {
    expect(linkW4Modules('L4')).toEqual(['N', 'P', 'S', 'U']);
  });

  it('throws on unknown link id', () => {
    expect(() => linkW4Modules('UNKNOWN' as LinkId)).toThrow();
  });

  it('M5: Object.keys(SALES_MODULE_W4).sort() equals [...MODULE_IDS].sort()', () => {
    expect(Object.keys(SALES_MODULE_W4).sort()).toEqual([...MODULE_IDS].sort());
  });

  it('M6: all W4 modules match ALL_W4_MODULE_IDS with no duplicates', () => {
    const allW4 = [...Object.values(SALES_MODULE_W4).flat(), ...ALWAYS_ON_W4].sort();
    expect(new Set(allW4).size).toBe(allW4.length);
    expect(allW4).toEqual([...ALL_W4_MODULE_IDS].sort());
  });

  it('M7: MODULE_LINKS structure and requirements match PRD', () => {
    expect(MODULE_LINKS.map(l => l.id)).toEqual(['L1', 'L2', 'L3', 'L4']);
    const byId = Object.fromEntries(MODULE_LINKS.map(l => [l.id, l]));
    expect(byId.L1.requires).toEqual(['sales', 'scm']);
    expect(byId.L2.requires).toEqual(['scm', 'finance']);
    expect(byId.L3.requires).toEqual(['approval', 'sales']);
    expect(byId.L4.requires).toEqual(['production', 'sales']);
  });
});
