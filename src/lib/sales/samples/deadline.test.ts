import { describe, it, expect } from 'vitest';
import { calculateSampleDueDate, isSampleOverdue, getSampleDaysRemaining } from './deadline';

describe('Sample Deadline & KST Calculations', () => {
  it('calculateSampleDueDate: 발송일 기준 14일 뒤의 KST 날짜를 계산한다', () => {
    const due = calculateSampleDueDate('2026-11-01', 14);
    expect(due).toBe('2026-11-15');
  });

  it('calculateSampleDueDate: 기본 14일 및 사용자 지정 일수 지원', () => {
    const due7 = calculateSampleDueDate('2026-11-01', 7);
    expect(due7).toBe('2026-11-08');
  });

  it('isSampleOverdue: 기준일이 마감일보다 늦으면 true를 반환한다', () => {
    const refDate = new Date('2026-11-20T12:00:00Z');
    expect(isSampleOverdue('2026-11-15', refDate)).toBe(true);
  });

  it('isSampleOverdue: 기준일이 마감일 이전이거나 같으면 false를 반환한다', () => {
    const refDate = new Date('2026-11-15T00:00:00Z');
    expect(isSampleOverdue('2026-11-15', refDate)).toBe(false);
    expect(isSampleOverdue('2026-11-20', refDate)).toBe(false);
  });

  it('isSampleOverdue: dueDate가 비어있으면 false를 반환한다', () => {
    expect(isSampleOverdue(null)).toBe(false);
    expect(isSampleOverdue(undefined)).toBe(false);
    expect(isSampleOverdue('')).toBe(false);
  });

  it('getSampleDaysRemaining: 남은 일수를 KST 기준으로 올바르게 계산한다', () => {
    // 2026-11-10 기준 2026-11-15는 5일 남음
    const refDate = new Date('2026-11-10T05:00:00Z'); // KST: 2026-11-10 14:00:00
    expect(getSampleDaysRemaining('2026-11-15', refDate)).toBe(5);
  });
});
