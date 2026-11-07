import { describe, expect, it } from 'vitest';
import { calculateBudget } from '../calc';

const calc = (allocated: string, actual: string, requested = '0') =>
  calculateBudget({ allocated, actual, requested, controlMode: 'BLOCK' });

describe('budget exact arithmetic and validation', () => {
  it('keeps full signed bigint precision beyond the safe Number limit', () => {
    expect(calc('9223372036854775807', '9223372036854775806')).toMatchObject({
      actual_krw: '9223372036854775806', remaining_krw: '1', projected_pct: '99.9', level: 'NOTIFY',
    });
    expect(calc('9223372036854775807', '9223372036854775807').level).toBe('BLOCK');
  });

  it('treats an explicit zero allocation as no spending allowance', () => {
    expect(calc('0', '0')).toMatchObject({ level: 'NONE', projected_pct: null, exceeded: false });
    expect(calc('0', '0', '1')).toMatchObject({ level: 'BLOCK', remaining_krw: '0', exceeded: true });
  });

  it('preserves signed credits and floors percentage tenths', () => {
    expect(calc('3', '-1')).toMatchObject({ remaining_krw: '4', projected_pct: '-33.4' });
    expect(calc('10000', '7999').projected_pct).toBe('79.9');
    expect(calc('10000', '8000').level).toBe('NOTIFY');
    expect(calc('10000', '9999', '1').level).toBe('BLOCK');
  });

  it.each(['', ' ', '1.5', '1e3', '+1', '9223372036854775808'])('rejects malformed or overflowing money %s', (amount) => {
    expect(() => calc('100', amount)).toThrow();
  });

  it('rejects negative allocation, requests, and overflowing arithmetic', () => {
    expect(() => calc('-1', '0')).toThrow();
    expect(() => calc('100', '0', '-1')).toThrow();
    expect(() => calc('100', '9223372036854775807', '1')).toThrow();
    expect(() => calc('9223372036854775807', '-1')).toThrow();
  });

  it('applies WARN and NONE policies without silently accepting invalid policy', () => {
    expect(calculateBudget({ allocated: '100', actual: '101', controlMode: 'WARN' }).level).toBe('WARN');
    expect(calculateBudget({ allocated: '100', actual: '101', controlMode: 'NONE' }).level).toBe('NONE');
    expect(() => calculateBudget({ allocated: '100', actual: '101', controlMode: 'bad' as 'BLOCK' })).toThrow();
  });
});
