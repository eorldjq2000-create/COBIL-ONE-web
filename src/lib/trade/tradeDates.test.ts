import { describe, it, expect } from 'vitest';
import { normalizeTradeDate, validateDateSequence } from './tradeDates';

describe('Trade Date Normalization & Validation', () => {
  const defaultToday = { today: '2026-10-10' };

  it('normalizes unambiguous dates to ISO format YYYY-MM-DD', () => {
    expect(normalizeTradeDate('09-OCT-2026', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-09',
    });
    expect(normalizeTradeDate('2026.10.09', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-09',
    });
    expect(normalizeTradeDate('2026-10-09', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-09',
    });
    expect(normalizeTradeDate('2026/10/09', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-09',
    });
  });

  it('marks ambiguous MM/DD/YYYY or DD/MM/YYYY dates as UNCERTAIN', () => {
    // 10/09/2026 is ambiguous (could be Oct 9 or Sep 10)
    const res1 = normalizeTradeDate('10/09/2026', defaultToday);
    expect(res1.status).toBe('UNCERTAIN');
    expect(res1.value).toBeDefined();

    // 03/04/2026 is ambiguous
    const res2 = normalizeTradeDate('03/04/2026', defaultToday);
    expect(res2.status).toBe('UNCERTAIN');

    // 09.10.2026 is ambiguous
    const res3 = normalizeTradeDate('09.10.2026', defaultToday);
    expect(res3.status).toBe('UNCERTAIN');
  });

  it('identifies unambiguous slash dates when day > 12', () => {
    // 25/10/2026 -> Day is 25, Month is 10
    expect(normalizeTradeDate('25/10/2026', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-25',
    });
    // 10/25/2026 -> Month is 10, Day is 25
    expect(normalizeTradeDate('10/25/2026', defaultToday)).toEqual({
      status: 'OK',
      value: '2026-10-25',
    });
  });

  it('rejects invalid calendar dates with FAILED_CHECK', () => {
    expect(normalizeTradeDate('2026-02-30', defaultToday).status).toBe('FAILED_CHECK');
    expect(normalizeTradeDate('2026-13-01', defaultToday).status).toBe('FAILED_CHECK');
    expect(normalizeTradeDate('2026-04-31', defaultToday).status).toBe('FAILED_CHECK');
    expect(normalizeTradeDate('', defaultToday).status).toBe('FAILED_CHECK');
  });

  it('rejects dates more than 31 days in the future', () => {
    const today = '2026-10-10';
    // 31 days future: 2026-11-10 is exactly 31 days (passes)
    expect(normalizeTradeDate('2026-11-10', { today }).status).toBe('OK');

    // 32 days future: 2026-11-11 is 32 days (fails)
    const resFuture = normalizeTradeDate('2026-11-11', { today });
    expect(resFuture.status).toBe('FAILED_CHECK');
    expect(resFuture.reason).toBe('EXCEEDS_31_DAYS_FUTURE');
  });

  it('validates date sequence: issue_date >= on_board_date', () => {
    // Valid: issue equals on_board
    expect(validateDateSequence('2026-10-09', '2026-10-09', defaultToday)).toBe(true);
    // Valid: issue is after on_board
    expect(validateDateSequence('2026-10-10', '2026-10-09', defaultToday)).toBe(true);
    // Invalid: issue is before on_board
    expect(validateDateSequence('2026-10-01', '2026-10-09', defaultToday)).toBe(false);
    // Invalid: corrupted date
    expect(validateDateSequence('2026-02-30', '2026-10-09', defaultToday)).toBe(false);
  });
});
