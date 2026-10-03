import { describe, it, expect } from 'vitest';
import { judgeBySpec } from './judgeBySpec';
import { generateInspectionNumber } from './inspectionService';
import type { QmsSpec } from './qmsSpecTypes';

function hasUndefined(obj: any): boolean {
  if (obj === undefined) return true;
  if (obj === null || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (obj[key] === undefined) return true;
    if (hasUndefined(obj[key])) return true;
  }
  return false;
}

describe('i2a.fix2 - Unit & Undefined Handling', () => {
  it('PASS_FAIL item with empty unit spec produces 0 undefined values in result object', () => {
    const spec: QmsSpec = {
      id: 'SPEC-TEST-1',
      item_key: 'ITEM-1',
      match_keys: ['ITEM-1'],
      item_name: '테스트1',
      inspection_type: 'INCOMING',
      version: 1,
      active: true,
      aql_level: 'II',
      aql_value: 2.5,
      items: [
        {
          item_no: 1,
          name: '외관 검사',
          type: 'PASS_FAIL',
          unit: '', // empty unit
          lower: null,
          upper: null,
          critical: true,
        },
      ],
      created_by: 'user-1',
      created_by_name: '테스터',
      created_at: new Date().toISOString(),
    };

    const samples = [{ '1': 'OK' }];
    const result = judgeBySpec(spec, samples, 1);

    expect(result.judgment).toBe('PASS');
    expect(hasUndefined(result)).toBe(false);
    expect(result.item_summary[0].unit).toBeNull();
    expect(result.item_summary[0].lower).toBeNull();
    expect(result.item_summary[0].upper).toBeNull();
  });

  it('measures 10 against { lower: 9.5, upper: null } successfully passes', () => {
    const spec: QmsSpec = {
      id: 'SPEC-TEST-2',
      item_key: 'ITEM-2',
      match_keys: ['ITEM-2'],
      item_name: '테스트2',
      inspection_type: 'INCOMING',
      version: 1,
      active: true,
      aql_level: 'II',
      aql_value: 2.5,
      items: [
        {
          item_no: 1,
          name: '인장강도',
          type: 'NUMERIC',
          unit: 'MPa',
          lower: 9.5,
          upper: null, // no upper limit
          critical: false,
        },
      ],
      created_by: 'user-1',
      created_by_name: '테스터',
      created_at: new Date().toISOString(),
    };

    const samples = [{ '1': 10 }];
    const result = judgeBySpec(spec, samples, 1);

    expect(result.judgment).toBe('PASS');
    expect(result.item_summary[0].lower).toBe(9.5);
    expect(result.item_summary[0].upper).toBeNull();
    expect(result.item_summary[0].judgment).toBe('PASS');
    expect(hasUndefined(result)).toBe(false);
  });

  it('generateInspectionNumber strips prefix and preserves at least 8 hex characters', () => {
    const num1 = generateInspectionNumber('IB_20261003_ORDER_123');
    expect(num1.startsWith('INSP-')).toBe(true);
    // Suffix should be 8 hex characters (e.g. INSP-YYYYMM-XXXXXXXX)
    const parts = num1.split('-');
    expect(parts.length).toBeGreaterThanOrEqual(3);
    const suffix = parts[parts.length - 1];
    expect(suffix.length).toBe(8);
  });
});
