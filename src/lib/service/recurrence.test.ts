import { describe, it, expect } from 'vitest';
import { isRecurrenceTicket } from './recurrence';

describe('recurrence', () => {
  const baseDate = '2026-11-04T10:00:00.000Z';

  it('90일 이내 동일 시리얼 재접수는 재발 판정', () => {
    // 30일 전
    const prevDate = '2026-10-05T10:00:00.000Z';
    expect(isRecurrenceTicket(baseDate, prevDate, 90)).toBe(true);
  });

  it('정확히 90일 경계에서도 재발 판정', () => {
    const prevDate = new Date(new Date(baseDate).getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
    expect(isRecurrenceTicket(baseDate, prevDate, 90)).toBe(true);
  });

  it('91일 전 접수는 재발 아님', () => {
    const prevDate = new Date(new Date(baseDate).getTime() - 91 * 24 * 60 * 60 * 1000).toISOString();
    expect(isRecurrenceTicket(baseDate, prevDate, 90)).toBe(false);
  });

  it('이전 접수일이 더 미래이거나 유효하지 않으면 재발 아님', () => {
    expect(isRecurrenceTicket('2026-10-01', '2026-10-02')).toBe(false);
    expect(isRecurrenceTicket('invalid', '2026-10-01')).toBe(false);
  });
});
