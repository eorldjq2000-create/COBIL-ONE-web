import { describe, expect, it } from 'vitest';
import { addMonthsClamped, formatClampedKstDate } from './addMonthsClamped';

describe('addMonthsClamped', () => {
  // 1. 2026-01-31 + 1개월 -> 2026-02-28 (비윤년 2월 말일 clamp)
  it('1. 2026-01-31 + 1개월 -> 2026-02-28', () => {
    const from = new Date('2026-01-31T00:00:00.000Z');
    const result = addMonthsClamped(from, 1);
    expect(formatClampedKstDate(result)).toBe('2026-02-28');
    expect(result.toISOString()).toBe('2026-02-28T14:59:59.999Z');
  });

  // 2. 2028-02-29 + 12개월 -> 2029-02-28 (윤년 2/29에서 평년 2/28로 clamp)
  it('2. 2028-02-29 + 12개월 -> 2029-02-28', () => {
    const from = new Date('2028-02-29T00:00:00.000Z');
    const result = addMonthsClamped(from, 12);
    expect(formatClampedKstDate(result)).toBe('2029-02-28');
    expect(result.toISOString()).toBe('2029-02-28T14:59:59.999Z');
  });

  // 3. 2024-02-29 + 48개월 -> 2028-02-29 (윤년 -> 다음 윤년 4년 후 2/29 보존)
  it('3. 2024-02-29 + 48개월 -> 2028-02-29 (윤년 보존)', () => {
    const from = new Date('2024-02-29T00:00:00.000Z');
    const result = addMonthsClamped(from, 48);
    expect(formatClampedKstDate(result)).toBe('2028-02-29');
    expect(result.toISOString()).toBe('2028-02-29T14:59:59.999Z');
  });

  // 4. 2026-03-31 + 1개월 -> 2026-04-30 (31일 -> 30일 clamp)
  it('4. 2026-03-31 + 1개월 -> 2026-04-30 (31 -> 30일)', () => {
    const from = new Date('2026-03-31T00:00:00.000Z');
    const result = addMonthsClamped(from, 1);
    expect(formatClampedKstDate(result)).toBe('2026-04-30');
    expect(result.toISOString()).toBe('2026-04-30T14:59:59.999Z');
  });

  // 5. 2026-11-15 + 2개월 -> 2027-01-15 (연도 이월)
  it('5. 2026-11-15 + 2개월 -> 2027-01-15 (연도 이월)', () => {
    const from = new Date('2026-11-15T00:00:00.000Z');
    const result = addMonthsClamped(from, 2);
    expect(formatClampedKstDate(result)).toBe('2027-01-15');
    expect(result.toISOString()).toBe('2027-01-15T14:59:59.999Z');
  });

  // 6. 2026-08-31 + 1개월 -> 2026-09-30 (31일 -> 30일 clamp)
  it('6. 2026-08-31 + 1개월 -> 2026-09-30 (31 -> 30일)', () => {
    const from = new Date('2026-08-31T00:00:00.000Z');
    const result = addMonthsClamped(from, 1);
    expect(formatClampedKstDate(result)).toBe('2026-09-30');
    expect(result.toISOString()).toBe('2026-09-30T14:59:59.999Z');
  });
});
