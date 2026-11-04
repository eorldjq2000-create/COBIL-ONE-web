import { describe, it, expect } from 'vitest';
import {
  kstEndOfDayAfter,
  KST_OFFSET_MS,
  toKstDate,
  formatKstDate,
  formatKstDateTime,
  formatKstTime,
} from './kst';

describe('kstEndOfDayAfter', () => {
  it('1. days:1 on 2026-09-11T00:30:00Z -> 2026-09-12T14:59:59.999Z (KST 9/12 23:59:59.999)', () => {
    const input = new Date('2026-09-11T00:30:00Z');
    const result = kstEndOfDayAfter(input, { days: 1 });
    expect(result.toISOString()).toBe('2026-09-12T14:59:59.999Z');
    expect(result.getTime() + KST_OFFSET_MS).toBe(new Date('2026-09-12T23:59:59.999Z').getTime());
  });

  it('2. [핵심 핀] days:0 on 2026-09-10T15:30:00Z -> 2026-09-11T14:59:59.999Z (UTC로는 9/10이지만 KST로는 9/11)', () => {
    const input = new Date('2026-09-10T15:30:00Z');
    const result = kstEndOfDayAfter(input, { days: 0 });
    expect(result.toISOString()).toBe('2026-09-11T14:59:59.999Z');
    // input의 UTC 일자는 10일이지만, KST 기준 날짜는 11일이므로 11일 23:59:59.999 KST로 계산됨
    expect(input.getUTCDate()).toBe(10);
    const kstDate = new Date(input.getTime() + KST_OFFSET_MS);
    expect(kstDate.getUTCDate()).toBe(11);
  });

  it('3. months:1 on 2026-09-11T00:30:00Z -> 2026-10-11T14:59:59.999Z', () => {
    const input = new Date('2026-09-11T00:30:00Z');
    const result = kstEndOfDayAfter(input, { months: 1 });
    expect(result.toISOString()).toBe('2026-10-11T14:59:59.999Z');
  });

  it('4. [월말 오버플로] months:1 on 2026-01-31T00:30:00Z -> 2026-03-03T14:59:59.999Z (setUTCMonth overflow)', () => {
    const input = new Date('2026-01-31T00:30:00Z');
    const result = kstEndOfDayAfter(input, { months: 1 });
    // 1월 31일 + 1개월 -> 2월 31일 -> 2026년 2월은 28일까지 있으므로 3월 3일로 오버플로
    expect(result.toISOString()).toBe('2026-03-03T14:59:59.999Z');
  });

  it('5. [원본 불변] 인자로 준 Date 객체가 변하지 않는다', () => {
    const originalTime = new Date('2026-09-11T00:30:00Z').getTime();
    const input = new Date(originalTime);
    kstEndOfDayAfter(input, { months: 1, days: 5 });
    expect(input.getTime()).toBe(originalTime);
  });

  it('6. [연 경계] days:1 on 2026-12-31T15:30:00Z -> 2027-01-02T14:59:59.999Z (KST 2027-01-02 23:59:59.999)', () => {
    const input = new Date('2026-12-31T15:30:00Z');
    // UTC 2026-12-31 15:30 -> KST 2027-01-01 00:30
    // + days:1 -> KST 2027-01-02 23:59:59.999 -> UTC 2027-01-02 14:59:59.999
    const result = kstEndOfDayAfter(input, { days: 1 });
    expect(result.toISOString()).toBe('2027-01-02T14:59:59.999Z');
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

