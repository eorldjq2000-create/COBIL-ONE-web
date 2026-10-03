import { describe, expect, it } from 'vitest';
import { assertStrictKstDate, isStrictKstDate, StrictDateError } from './strictDate';
import { AccountingMonthFormatError } from './monthLock';

describe('strictDate', () => {
  it('passes valid YYYY-MM-DD calendar dates', () => {
    expect(() => assertStrictKstDate('2026-10-03')).not.toThrow();
    expect(() => assertStrictKstDate('2024-02-29')).not.toThrow(); // 2024 leap year
    expect(isStrictKstDate('2026-10-03')).toBe(true);
    expect(isStrictKstDate('2024-02-29')).toBe(true);
  });

  it('fails invalid formats with StrictDateError', () => {
    const invalidFormats = [
      '2026/10/03',
      '2026-10-3',
      '2026-1-03',
      '2026-10-03extra',
      '2026-10',
      'bad-date',
      '',
    ];
    for (const fmt of invalidFormats) {
      expect(() => assertStrictKstDate(fmt)).toThrow(StrictDateError);
      expect(() => assertStrictKstDate(fmt)).toThrow(AccountingMonthFormatError);
      expect(isStrictKstDate(fmt)).toBe(false);
    }
  });

  it('fails non-existent calendar dates (e.g. 2026-02-29, 2026-02-31, 2026-04-31)', () => {
    const nonExistentDates = [
      '2026-02-29', // 2026 is not a leap year
      '2026-02-31',
      '2026-04-31', // April has 30 days
      '2026-06-31',
      '2026-09-31',
      '2026-11-31',
      '2026-13-01',
      '2026-00-10',
    ];
    for (const dt of nonExistentDates) {
      expect(() => assertStrictKstDate(dt)).toThrow(StrictDateError);
      try {
        assertStrictKstDate(dt);
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(StrictDateError);
        const sErr = err as StrictDateError;
        expect(sErr.status).toBe(400);
        expect(sErr.code).toBe('INVALID_DATE');
      }
      expect(isStrictKstDate(dt)).toBe(false);
    }
  });

  it('fails non-string values', () => {
    expect(() => assertStrictKstDate(null as any)).toThrow(StrictDateError);
    expect(() => assertStrictKstDate(undefined as any)).toThrow(StrictDateError);
  });
});
