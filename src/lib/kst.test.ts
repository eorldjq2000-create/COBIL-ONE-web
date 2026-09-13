import { describe, it, expect } from 'vitest';
import {
  kstEndOfDayAfter,
  KST_OFFSET_MS,
  toKstDateString,
  toKstDateTimeString,
  kstDateStringAfterDays,
  toKstWorkDateString,
  toKstYearMonth,
  kstMidnight,
  toKstDate,
  formatKstDate,
  formatKstDateTime,
  formatKstTime,
} from './kst';

describe('KST 날짜 유틸리티 경계값 테스트', () => {
  it('toKstDateString - KST 23:59:59 (14:59:59Z) 경계', () => {
    const input = new Date('2026-01-01T14:59:59Z');
    expect(toKstDateString(input)).toBe('2026-01-01');
  });

  it('toKstDateString - KST 00:00:00 (15:00:00Z) 경계 (UTC 계산 시 실패하는 케이스)', () => {
    const input = new Date('2026-01-01T15:00:00Z');
    expect(toKstDateString(input)).toBe('2026-01-02');
  });

  it('toKstDateString - 평년 월말 넘김 (2026-02-28 15:00:00Z -> 2026-03-01)', () => {
    const input = new Date('2026-02-28T15:00:00Z');
    expect(toKstDateString(input)).toBe('2026-03-01');
  });

  it('toKstDateString - 윤년 (2028-02-28 15:00:00Z -> 2028-02-29)', () => {
    const input = new Date('2028-02-28T15:00:00Z');
    expect(toKstDateString(input)).toBe('2028-02-29');
  });

  it('toKstDateString & toKstYearMonth - 연도 넘김 (2026-12-31 15:00:00Z -> 2027-01-01 / 2027-01)', () => {
    const input = new Date('2026-12-31T15:00:00Z');
    expect(toKstDateString(input)).toBe('2027-01-01');
    expect(toKstYearMonth(input)).toBe('2027-01');
  });

  it('toKstWorkDateString - 06시 이전 (2026-01-01T20:59:59Z, KST 05:59:59 -> 2026-01-01)', () => {
    const input = new Date('2026-01-01T20:59:59Z');
    expect(toKstWorkDateString(input)).toBe('2026-01-01');
  });

  it('toKstWorkDateString - 06시 정각 (2026-01-01T21:00:00Z, KST 06:00:00 -> 2026-01-02)', () => {
    const input = new Date('2026-01-01T21:00:00Z');
    expect(toKstWorkDateString(input)).toBe('2026-01-02');
  });

  it('kstDateStringAfterDays - 14일 후 계산 (2026-01-01T15:00:00Z, days=14 -> 2026-01-16)', () => {
    const input = new Date('2026-01-01T15:00:00Z');
    expect(kstDateStringAfterDays(14, input)).toBe('2026-01-16');
  });

  it('toKstDateTimeString - KST 00:00:00 (2026-01-01T15:00:00Z -> 2026-01-02 00:00:00)', () => {
    const input = new Date('2026-01-01T15:00:00Z');
    expect(toKstDateTimeString(input)).toBe('2026-01-02 00:00:00');
  });

  it('회귀 방지 - toKstDateString과 UTC toISOString 결과 상이함 검증', () => {
    const input = new Date('2026-01-01T15:00:00Z');
    const kstResult = toKstDateString(input);
    const utcResult = input.toISOString().split('T')[0];
    expect(kstResult).not.toBe(utcResult);
    expect(kstResult).toBe('2026-01-02');
    expect(utcResult).toBe('2026-01-01');
  });

  describe('kstMidnight', () => {
    it('1. 오늘 KST 자정 - from: UTC 00:30 (2026-09-11T00:30:00Z -> 2026-09-10T15:00:00Z)', () => {
      const result = kstMidnight(0, new Date('2026-09-11T00:30:00Z'));
      expect(result.toISOString()).toBe('2026-09-10T15:00:00.000Z');
    });

    it('2. 오늘 KST 자정 - from: UTC 전날 15:30 (2026-09-10T15:30:00Z -> 2026-09-10T15:00:00Z)', () => {
      const result = kstMidnight(0, new Date('2026-09-10T15:30:00Z'));
      expect(result.toISOString()).toBe('2026-09-10T15:00:00.000Z');
    });

    it('3. 어제 KST 자정 - from: UTC 00:30 (2026-09-11T00:30:00Z -> 2026-09-09T15:00:00Z)', () => {
      const result = kstMidnight(1, new Date('2026-09-11T00:30:00Z'));
      expect(result.toISOString()).toBe('2026-09-09T15:00:00.000Z');
    });

    it('4. 월 경계 어제 KST 자정 - from: 2026-10-01T02:00:00Z -> 2026-09-29T15:00:00Z', () => {
      const result = kstMidnight(1, new Date('2026-10-01T02:00:00Z'));
      expect(result.toISOString()).toBe('2026-09-29T15:00:00.000Z');
    });
  });

  describe('표시용 KST 포맷터 (toKstDate, formatKstDate, formatKstDateTime, formatKstTime)', () => {
    it('1. Timestamp({ seconds }) 수용', () => {
      // 1726066800초 = 2024-09-11T15:00:00Z -> KST 2024-09-12 00:00:00
      const ts = { seconds: 1726066800 };
      expect(toKstDate(ts)).toBeInstanceOf(Date);
      expect(formatKstDate(ts)).toBe('2024-09-12');
      expect(formatKstDateTime(ts)).toBe('2024-09-12 00:00');
    });

    it('2. { toDate } 객체 수용', () => {
      const obj = { toDate: () => new Date('2026-09-11T15:00:00Z') };
      expect(toKstDate(obj)).toBeInstanceOf(Date);
      expect(formatKstDate(obj)).toBe('2026-09-12');
    });

    it('3. ISO 문자열 수용', () => {
      const iso = '2026-09-11T15:00:00Z';
      expect(formatKstDate(iso)).toBe('2026-09-12');
      expect(formatKstDateTime(iso)).toBe('2026-09-12 00:00');
    });

    it('4. ms number 수용', () => {
      const ms = new Date('2026-09-11T15:00:00Z').getTime();
      expect(formatKstDate(ms)).toBe('2026-09-12');
      expect(formatKstDateTime(ms)).toBe('2026-09-12 00:00');
    });

    it('5. Date 객체 수용', () => {
      const d = new Date('2026-09-11T15:00:00Z');
      expect(formatKstDate(d)).toBe('2026-09-12');
      expect(formatKstDateTime(d)).toBe('2026-09-12 00:00');
      expect(formatKstTime(d)).toBe('00:00');
    });

    it('6. null/undefined/"garbage" -> 빈 문자열 및 null 반환 (예외 미발생)', () => {
      expect(toKstDate(null)).toBeNull();
      expect(toKstDate(undefined)).toBeNull();
      expect(toKstDate('garbage')).toBeNull();
      expect(formatKstDate(null)).toBe('');
      expect(formatKstDate(undefined)).toBe('');
      expect(formatKstDate('garbage')).toBe('');
      expect(formatKstDateTime(null)).toBe('');
      expect(formatKstDateTime(undefined)).toBe('');
      expect(formatKstDateTime('garbage')).toBe('');
      expect(formatKstTime(null)).toBe('');
      expect(formatKstTime(undefined)).toBe('');
      expect(formatKstTime('garbage')).toBe('');
    });

    it('7. UTC 자정 직전(2026-09-11T14:59:59Z)이 KST 2026-09-11 23:59 로', () => {
      const input = '2026-09-11T14:59:59Z';
      expect(formatKstDate(input)).toBe('2026-09-11');
      expect(formatKstDateTime(input)).toBe('2026-09-11 23:59');
      expect(formatKstTime(input)).toBe('23:59');
    });

    it('8. UTC 15:00(2026-09-11T15:00:00Z)이 KST 다음날 00:00 / 2026-09-12 로', () => {
      const input = '2026-09-11T15:00:00Z';
      expect(formatKstDate(input)).toBe('2026-09-12');
      expect(formatKstDateTime(input)).toBe('2026-09-12 00:00');
      expect(formatKstTime(input)).toBe('00:00');
    });
  });

  describe('kstEndOfDayAfter', () => {
    it('1. 월말(1/31 UTC 15:30) -> 2026-03-01T14:59:59.999Z', () => {
      const res = kstEndOfDayAfter(new Date('2026-01-31T15:30:00Z'), { months: 1 });
      expect(res.toISOString()).toBe('2026-03-01T14:59:59.999Z');
    });

    it('2. 월중(9/12 UTC 15:00 및 KST 자정 직전) -> 말일 23:59:59.999 KST', () => {
      const resA = kstEndOfDayAfter(new Date('2026-09-12T15:00:00Z'), { months: 1 });
      expect(resA.toISOString()).toBe('2026-10-13T14:59:59.999Z');
      const resB = kstEndOfDayAfter(new Date('2026-09-12T14:59:59.999Z'), { months: 1 });
      expect(resB.toISOString()).toBe('2026-10-12T14:59:59.999Z');
    });

    it('3. 연말(12/31) -> 연초 KST 23:59:59.999', () => {
      const resA = kstEndOfDayAfter(new Date('2026-12-31T15:30:00Z'), { months: 1 });
      expect(resA.toISOString()).toBe('2027-02-01T14:59:59.999Z');
      const resB = kstEndOfDayAfter(new Date('2026-12-31T05:00:00Z'), { months: 1 });
      expect(resB.toISOString()).toBe('2027-01-31T14:59:59.999Z');
    });

    it('4. admin 호환성 및 원본 불변', () => {
      const input = new Date('2026-09-11T00:30:00Z');
      const res = kstEndOfDayAfter(input, { days: 1 });
      expect(res.toISOString()).toBe('2026-09-12T14:59:59.999Z');
      expect(input.toISOString()).toBe('2026-09-11T00:30:00.000Z');
    });
  });
});
