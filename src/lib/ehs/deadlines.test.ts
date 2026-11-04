import { describe, it, expect } from 'vitest';
import {
  getCurrentHalfYear,
  isDateOverdue,
  daysUntil,
  findEarliestReassessmentMonth,
  checkReviewHalfYearStatus,
} from './deadlines';

describe('EHS Deadlines & Period Pure Functions', () => {
  it('determines KST half year correctly', () => {
    // 2026-03-15 KST -> 2026 상반기
    const dateH1 = new Date('2026-03-15T00:00:00Z');
    const h1 = getCurrentHalfYear(dateH1);
    expect(h1.year).toBe(2026);
    expect(h1.half).toBe(1);
    expect(h1.label).toBe('2026 상반기');

    // 2026-11-04 KST -> 2026 하반기
    const dateH2 = new Date('2026-11-04T00:00:00Z');
    const h2 = getCurrentHalfYear(dateH2);
    expect(h2.year).toBe(2026);
    expect(h2.half).toBe(2);
    expect(h2.label).toBe('2026 하반기');
  });

  it('calculates overdue status relative to baseDate', () => {
    const base = new Date('2026-11-04T00:00:00Z');
    expect(isDateOverdue('2026-11-01', base)).toBe(true);
    expect(isDateOverdue('2026-11-04', base)).toBe(false);
    expect(isDateOverdue('2026-11-10', base)).toBe(false);
  });

  it('calculates daysUntil target date', () => {
    const base = new Date('2026-11-04T00:00:00Z');
    expect(daysUntil('2026-11-06', base)).toBe(2);
    expect(daysUntil('2026-11-04', base)).toBe(0);
    expect(daysUntil('2026-11-02', base)).toBe(-2);
  });

  it('finds earliest reassessment month', () => {
    const items = [
      { reassessment_date: '2027-05-10', status: 'ASSESSED' },
      { reassessment_date: '2027-01-15', status: 'ACTION_REQUIRED' },
      { reassessment_date: '2026-12-01', status: 'CLOSED' }, // closed excluded
    ];
    expect(findEarliestReassessmentMonth(items)).toBe('2027-01');

    expect(findEarliestReassessmentMonth([])).toBe('없음');
  });

  it('checks half year review status', () => {
    const reviewsSigned = [
      { target_period: '2026 하반기', status: 'SIGNED' },
    ];
    const base = new Date('2026-11-04T00:00:00Z');
    const res1 = checkReviewHalfYearStatus(reviewsSigned, '2026 하반기', base);
    expect(res1.isCompleted).toBe(true);
    expect(res1.label).toBe('2026 하반기 완료');

    const reviewsDraft = [
      { target_period: '2026 하반기', status: 'DRAFT' },
    ];
    const res2 = checkReviewHalfYearStatus(reviewsDraft, '2026 하반기', base);
    expect(res2.isCompleted).toBe(false);
    expect(res2.label).toBe('2026 하반기 미완료');
  });
});
