import { describe, expect, it } from 'vitest';
import { leavePromotionStatus } from './leavePromotion';

describe('lib/hr/leavePromotion', () => {
  const baseDate = '2026-10-01';

  it('경계 90일: notice 레벨 반환', () => {
    // 2026-10-01부터 90일 후: 2026-12-30
    const result = leavePromotionStatus({
      availableHours: 40,
      periodEnd: '2026-12-30',
      today: baseDate,
    });
    expect(result).toEqual({ level: 'notice', daysLeft: 90 });
  });

  it('경계 31일: notice 레벨 반환', () => {
    // 2026-10-01부터 31일 후: 2026-11-01
    const result = leavePromotionStatus({
      availableHours: 24,
      periodEnd: '2026-11-01',
      today: baseDate,
    });
    expect(result).toEqual({ level: 'notice', daysLeft: 31 });
  });

  it('경계 30일: urgent 레벨 반환', () => {
    // 2026-10-01부터 30일 후: 2026-10-31
    const result = leavePromotionStatus({
      availableHours: 16,
      periodEnd: '2026-10-31',
      today: baseDate,
    });
    expect(result).toEqual({ level: 'urgent', daysLeft: 30 });
  });

  it('경계 0일: 당일 소멸 urgent 레벨 반환', () => {
    const result = leavePromotionStatus({
      availableHours: 8,
      periodEnd: '2026-10-01',
      today: baseDate,
    });
    expect(result).toEqual({ level: 'urgent', daysLeft: 0 });
  });

  it('잔여 0시간일 때: null 반환', () => {
    const result = leavePromotionStatus({
      availableHours: 0,
      periodEnd: '2026-10-31',
      today: baseDate,
    });
    expect(result).toBeNull();
  });

  it('잔여 음수(초과 사용)일 때: null 반환', () => {
    const result = leavePromotionStatus({
      availableHours: -8,
      periodEnd: '2026-10-31',
      today: baseDate,
    });
    expect(result).toBeNull();
  });

  it('소멸일까지 91일 이상 남은 경우: null 반환', () => {
    const result = leavePromotionStatus({
      availableHours: 40,
      periodEnd: '2026-12-31',
      today: baseDate,
    });
    expect(result).toBeNull();
  });

  it('소멸일이 누락되거나 "-" 인 경우: null 반환', () => {
    expect(leavePromotionStatus({ availableHours: 40, periodEnd: '-', today: baseDate })).toBeNull();
    expect(leavePromotionStatus({ availableHours: 40, periodEnd: null, today: baseDate })).toBeNull();
    expect(leavePromotionStatus({ availableHours: 40, periodEnd: undefined, today: baseDate })).toBeNull();
  });
});
