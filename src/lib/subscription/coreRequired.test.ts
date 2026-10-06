import { describe, expect, it } from 'vitest';
import { missingRequiredModules } from './moduleCatalog';

describe('missingRequiredModules', () => {
  it('(a) {sales:true}, 회사 core 없음 → [\'core\']', () => {
    expect(missingRequiredModules({ sales: true }, {})).toEqual(['core']);
  });

  it('(b) {sales:true}, 회사 core ACTIVE → []', () => {
    expect(missingRequiredModules({ sales: true }, { core: { status: 'ACTIVE' } })).toEqual([]);
  });

  it('(c) {sales:true}, core TRIAL → []', () => {
    expect(missingRequiredModules({ sales: true }, { core: { status: 'TRIAL' } })).toEqual([]);
  });

  it('(d) {core:true} → []', () => {
    expect(missingRequiredModules({ core: true }, {})).toEqual([]);
  });

  it('(e) {core:\'yes\'} → [] (truthy)', () => {
    expect(missingRequiredModules({ core: 'yes' }, {})).toEqual([]);
  });

  it('(f) {core:false}, 회사 core EXPIRED → [\'core\']', () => {
    expect(missingRequiredModules({ core: false }, { core: { status: 'EXPIRED' } })).toEqual(['core']);
  });

  it('(g) null 선택 → [\'core\']', () => {
    expect(missingRequiredModules(null, {})).toEqual(['core']);
  });
});
