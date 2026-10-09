import { describe, expect, it } from 'vitest';
import { parseUnitWeight, InvalidUnitWeightError } from './unitWeight';

describe('parseUnitWeight', () => {
  it('빈 값, null, undefined, 빈 문자열은 null을 반환한다', () => {
    expect(parseUnitWeight(null)).toBeNull();
    expect(parseUnitWeight(undefined)).toBeNull();
    expect(parseUnitWeight('')).toBeNull();
    expect(parseUnitWeight('   ')).toBeNull();
  });

  it('경계값 0과 100000은 허용된다', () => {
    expect(parseUnitWeight(0)).toBe(0);
    expect(parseUnitWeight('0')).toBe(0);
    expect(parseUnitWeight(100000)).toBe(100000);
    expect(parseUnitWeight('100000')).toBe(100000);
    expect(parseUnitWeight(50.25)).toBe(50.25);
    expect(parseUnitWeight(' 50.25 ')).toBe(50.25);
  });

  it('100000.1, -1, NaN, abc, 객체 등 비정상 값은 InvalidUnitWeightError(400)를 던진다', () => {
    expect(() => parseUnitWeight(100000.1)).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight('100000.1')).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight(-1)).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight('-1')).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight('abc')).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight({})).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight(NaN)).toThrow(InvalidUnitWeightError);
    expect(() => parseUnitWeight(Infinity)).toThrow(InvalidUnitWeightError);

    try {
      parseUnitWeight(-0.1);
    } catch (e: any) {
      expect(e).toBeInstanceOf(InvalidUnitWeightError);
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_UNIT_WEIGHT');
    }
  });
});
