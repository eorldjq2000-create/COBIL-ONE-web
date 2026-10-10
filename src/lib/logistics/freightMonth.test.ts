import { describe, it, expect } from 'vitest';
import {
  parseMonth,
  nextMonth,
  kstMonthRange,
  sheetDateRange,
  settleMonthOfDate,
  currentKstMonth,
} from './freightMonth';

describe('freightMonth', () => {
  it('parses valid months and rejects invalid ones', () => {
    expect(parseMonth('2026-10')).toBe('2026-10');
    expect(parseMonth('2020-01')).toBe('2020-01');
    expect(parseMonth('2100-12')).toBe('2100-12');

    expect(parseMonth('2026-13')).toBeNull();
    expect(parseMonth('2026-00')).toBeNull();
    expect(parseMonth('2026-1')).toBeNull();
    expect(parseMonth('202610')).toBeNull();
    expect(parseMonth('2019-12')).toBeNull();
    expect(parseMonth('2101-01')).toBeNull();
    expect(parseMonth(null)).toBeNull();
    expect(parseMonth(202610)).toBeNull();
    expect(parseMonth('')).toBeNull();
  });

  it('calculates nextMonth wrapping across year boundary', () => {
    expect(nextMonth('2026-10')).toBe('2026-11');
    expect(nextMonth('2026-12')).toBe('2027-01');
  });

  it('computes exact KST month range with UTC timestamps', () => {
    const { start, end } = kstMonthRange('2026-10');
    expect(start.toISOString()).toBe('2026-09-30T15:00:00.000Z');
    expect(end.toISOString()).toBe('2026-10-31T15:00:00.000Z');
  });

  it('computes sheet date range', () => {
    expect(sheetDateRange('2026-10')).toEqual({
      from: '2026-10-01',
      to: '2026-11-01',
    });
  });

  it('computes settle month across KST midnight boundaries', () => {
    // 2026-10-31 14:59:59.999Z + 9h = 2026-10-31 23:59:59.999 KST -> 2026-10
    const endOfOct = new Date('2026-10-31T14:59:59.999Z');
    expect(settleMonthOfDate(endOfOct)).toBe('2026-10');

    // 2026-10-31 15:00:00.000Z + 9h = 2026-11-01 00:00:00.000 KST -> 2026-11
    const startOfNov = new Date('2026-10-31T15:00:00.000Z');
    expect(settleMonthOfDate(startOfNov)).toBe('2026-11');
  });

  it('computes currentKstMonth using provided or current date', () => {
    expect(currentKstMonth(new Date('2026-10-31T14:59:59.999Z'))).toBe('2026-10');
    expect(currentKstMonth(new Date('2026-10-31T15:00:00.000Z'))).toBe('2026-11');
  });
});
