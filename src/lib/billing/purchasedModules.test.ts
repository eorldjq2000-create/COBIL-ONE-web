import { describe, expect, it } from 'vitest';
import { ALLOWED_MODULE_IDS, toPurchasedModules } from './purchasedModules';

describe('toPurchasedModules', () => {
  it('handles object with boolean values and returns sorted allowed keys', () => {
    const input = { core: true, scm: false, sales: true };
    expect(toPurchasedModules(input)).toEqual(['core', 'sales']);
  });

  it('handles array of strings and returns sorted allowed modules', () => {
    const input = ['sales', 'core', 'finance'];
    expect(toPurchasedModules(input)).toEqual(['core', 'finance', 'sales']);
  });

  it('deduplicates modules in array input', () => {
    const input = ['core', 'core', 'scm', 'scm'];
    expect(toPurchasedModules(input)).toEqual(['core', 'scm']);
  });

  it('ignores unknown module IDs in object and array inputs', () => {
    const objectInput = { core: true, unknown_module: true, hack: true };
    expect(toPurchasedModules(objectInput)).toEqual(['core']);

    const arrayInput = ['unknown_1', 'core', 'unknown_2', 'approval'];
    expect(toPurchasedModules(arrayInput)).toEqual(['approval', 'core']);
  });

  it('handles falsy or empty values safely', () => {
    expect(toPurchasedModules(null)).toEqual([]);
    expect(toPurchasedModules(undefined)).toEqual([]);
    expect(toPurchasedModules({})).toEqual([]);
    expect(toPurchasedModules([])).toEqual([]);
    expect(toPurchasedModules('')).toEqual([]);
    expect(toPurchasedModules(12345)).toEqual([]);
    expect(toPurchasedModules(true)).toEqual([]);
  });

  it('handles falsy values within object properly', () => {
    const input = {
      core: true,
      scm: 0,
      sales: false,
      finance: null,
      hr: undefined,
      approval: '',
    };
    expect(toPurchasedModules(input)).toEqual(['core']);
  });

  it('handles all 7 allowed modules and sorts them alphabetically', () => {
    const input = {
      core: true,
      scm: true,
      production: true,
      sales: true,
      finance: true,
      hr: true,
      approval: true,
    };
    expect(toPurchasedModules(input)).toEqual([
      'approval',
      'core',
      'finance',
      'hr',
      'production',
      'sales',
      'scm',
    ]);
  });

  it('has exactly the 8 expected module IDs', () => {
    expect([...ALLOWED_MODULE_IDS]).toEqual([
      'core',
      'scm',
      'production',
      'sales',
      'finance',
      'hr',
      'approval',
      'qms',
    ]);
  });
});
