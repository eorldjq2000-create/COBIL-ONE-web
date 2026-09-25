import { describe, it, expect } from 'vitest';
import { normalizeUsageDate } from './usageDate';
import { toKstDateString } from '@/lib/kst';

describe('normalizeUsageDate', () => {
  it('1: YYYY.MM.DD 시각 포함 형식 정규화 (2026.09.26 13:00 -> 2026-09-26)', () => {
    expect(normalizeUsageDate('2026.09.26 13:00')).toBe('2026-09-26');
  });

  it('2: YYYY/M/D 슬래시 및 한 자리 월/일 정규화 (2026/9/5 -> 2026-09-05)', () => {
    expect(normalizeUsageDate('2026/9/5')).toBe('2026-09-05');
  });

  it('3: YYYYMMDD 8자리 연속 숫자 정규화 (20260926 -> 2026-09-26)', () => {
    expect(normalizeUsageDate('20260926')).toBe('2026-09-26');
  });

  it('4: 존재하지 않는 달력 날짜는 null 반환 (2026-02-30 -> null)', () => {
    expect(normalizeUsageDate('2026-02-30')).toBeNull();
  });

  it('5: 빈 문자열 및 nullish 입력은 null 반환', () => {
    expect(normalizeUsageDate('')).toBeNull();
    expect(normalizeUsageDate('   ')).toBeNull();
    expect(normalizeUsageDate(null)).toBeNull();
    expect(normalizeUsageDate(undefined)).toBeNull();
  });

  it('6: Date 객체 및 Firestore Timestamp 객체는 KST 기준 YYYY-MM-DD 변환', () => {
    const testDate = new Date('2026-09-26T04:00:00.000Z');
    expect(normalizeUsageDate(testDate)).toBe(toKstDateString(testDate));

    const mockTimestamp = {
      toDate: () => testDate,
    };
    expect(normalizeUsageDate(mockTimestamp)).toBe(toKstDateString(testDate));
  });
});
