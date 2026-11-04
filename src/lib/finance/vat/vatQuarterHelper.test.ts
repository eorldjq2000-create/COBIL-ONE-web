import { describe, expect, it } from 'vitest';
import {
  getQuarterDateRange,
  isDateInQuarterKst,
  parseQuarter,
} from './vatQuarterHelper';

describe('vatQuarterHelper', () => {
  it('parses quarters correctly', () => {
    expect(parseQuarter('2026Q1')).toEqual({ year: 2026, q: 1 });
    expect(parseQuarter('2026-Q4')).toEqual({ year: 2026, q: 4 });
    expect(parseQuarter('invalid')).toBeNull();
  });

  it('generates quarter date ranges', () => {
    expect(getQuarterDateRange('2026Q1')).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(getQuarterDateRange('2026Q2')).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(getQuarterDateRange('2026Q3')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(getQuarterDateRange('2026Q4')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
  });

  it('correctly handles KST boundary conditions for quarters', () => {
    // 2026-09-30 15:00:00 UTC = 2026-10-01 00:00:00 KST (Q4 start)
    expect(isDateInQuarterKst('2026-09-30T15:00:00Z', '2026Q4')).toBe(true);
    expect(isDateInQuarterKst('2026-09-30T14:59:59Z', '2026Q4')).toBe(false);

    // 2026-12-31 14:59:59 UTC = 2026-12-31 23:59:59 KST (Q4 end)
    expect(isDateInQuarterKst('2026-12-31T14:59:59Z', '2026Q4')).toBe(true);

    // 2026-12-31 15:00:00 UTC = 2027-01-01 00:00:00 KST (2027 Q1)
    expect(isDateInQuarterKst('2026-12-31T15:00:00Z', '2026Q4')).toBe(false);

    // Plain local strings
    expect(isDateInQuarterKst('2026-10-15 12:00:00', '2026Q4')).toBe(true);
    expect(isDateInQuarterKst('2026-05-01', '2026Q2')).toBe(true);
  });
});
