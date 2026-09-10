import { describe, it, expect } from 'vitest';
import {
  toKstDateString,
  toKstDateTimeString,
  kstDateStringAfterDays,
  toKstWorkDateString,
  toKstYearMonth,
  kstMidnight,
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
});

