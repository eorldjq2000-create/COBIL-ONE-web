import { describe, expect, it } from 'vitest';
import { resolveYield } from './productionYield';

describe('resolveYield pure function', () => {
  it('defaults to good = planned, defect = 0 when inputs are omitted (backwards compatibility)', () => {
    const result = resolveYield({ planned: 20 });
    expect(result).toEqual({ good: 20, defect: 0 });
  });

  it('correctly resolves provided good and defect quantities', () => {
    const result = resolveYield({ planned: 20, good: 18, defect: 2 });
    expect(result).toEqual({ good: 18, defect: 2 });
  });

  it('defaults defect to 0 when only good is provided', () => {
    const result = resolveYield({ planned: 20, good: 15 });
    expect(result).toEqual({ good: 15, defect: 0 });
  });

  it('defaults good to remaining planned when only defect is provided', () => {
    const result = resolveYield({ planned: 20, defect: 3 });
    expect(result).toEqual({ good: 17, defect: 3 });
  });

  it('throws when planned is negative, 0, float, or NaN', () => {
    expect(() => resolveYield({ planned: -10 })).toThrow('VALIDATION_ERROR: 계획 수량');
    expect(() => resolveYield({ planned: 0 })).toThrow('VALIDATION_ERROR: 계획 수량');
    expect(() => resolveYield({ planned: 10.5 })).toThrow('VALIDATION_ERROR: 계획 수량');
    expect(() => resolveYield({ planned: NaN })).toThrow('VALIDATION_ERROR: 계획 수량');
  });

  it('throws when good is negative, float, or NaN', () => {
    expect(() => resolveYield({ planned: 10, good: -1 })).toThrow('VALIDATION_ERROR: 양품 수량');
    expect(() => resolveYield({ planned: 10, good: 5.5 })).toThrow('VALIDATION_ERROR: 양품 수량');
    expect(() => resolveYield({ planned: 10, good: NaN })).toThrow('VALIDATION_ERROR: 양품 수량');
  });

  it('throws when defect is negative, float, or NaN', () => {
    expect(() => resolveYield({ planned: 10, defect: -2 })).toThrow('VALIDATION_ERROR: 불량 수량');
    expect(() => resolveYield({ planned: 10, defect: 1.2 })).toThrow('VALIDATION_ERROR: 불량 수량');
    expect(() => resolveYield({ planned: 10, defect: NaN })).toThrow('VALIDATION_ERROR: 불량 수량');
  });

  it('throws when good + defect exceeds 2x planned quantity', () => {
    expect(() => resolveYield({ planned: 10, good: 15, defect: 6 })).toThrow('2배를 초과');
  });

  it('accepts good + defect exactly equal to 2x planned quantity', () => {
    const result = resolveYield({ planned: 10, good: 15, defect: 5 });
    expect(result).toEqual({ good: 15, defect: 5 });
  });
});
