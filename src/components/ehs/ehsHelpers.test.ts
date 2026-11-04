import { describe, it, expect } from 'vitest';
import { formatWon, formatKstDate, getRiskLevelBadge, getCountermeasureBadge } from './ehsHelpers';

describe('ehsHelpers', () => {
  it('formats amount in won without currency sign', () => {
    expect(formatWon(5000000)).toBe('5,000,000 원');
    expect(formatWon(0)).toBe('0 원');
    expect(formatWon(undefined)).toBe('0 원');
  });

  it('formats KST date properly', () => {
    expect(formatKstDate('2026-11-04')).toBe('2026-11-04');
    expect(formatKstDate(undefined)).toBe('-');
  });

  it('returns appropriate risk badges', () => {
    expect(getRiskLevelBadge(20).label).toBe('고위험');
    expect(getRiskLevelBadge(9).label).toBe('중위험');
    expect(getRiskLevelBadge(4).label).toBe('저위험');
  });

  it('returns countermeasure badges', () => {
    expect(getCountermeasureBadge('COMPLETED').label).toBe('완료');
    expect(getCountermeasureBadge('PENDING').label).toBe('미완료');
  });
});
