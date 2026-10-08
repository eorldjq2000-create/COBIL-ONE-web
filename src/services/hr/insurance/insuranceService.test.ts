import { describe, expect, it } from 'vitest';
import {
  containsResidentNumber,
  isValidMonthString,
} from './insuranceValidation';

describe('insuranceValidation', () => {
  it('주민등록번호 형태(13자리, 하이픈 포함/미포함) 탐지', () => {
    expect(containsResidentNumber('900101-1234567')).toBe(true);
    expect(containsResidentNumber('9001011234567')).toBe(true);
    expect(containsResidentNumber('1234567890123')).toBe(true);
    expect(containsResidentNumber(1234567890123)).toBe(true);
    expect(containsResidentNumber({ deep: { rrn: '900101-2234567' } })).toBe(true);
    expect(containsResidentNumber(['정상문자열', '1234567890123'])).toBe(true);

    expect(containsResidentNumber('일반 텍스트')).toBe(false);
    expect(containsResidentNumber('2026-03-01')).toBe(false);
    expect(containsResidentNumber('010-1234-5678')).toBe(false);
    expect(containsResidentNumber(1000000)).toBe(false);
    expect(containsResidentNumber(null)).toBe(false);
    expect(containsResidentNumber(undefined)).toBe(false);
  });

  it('YYYY-MM 형식 유효성 검사', () => {
    expect(isValidMonthString('2026-01')).toBe(true);
    expect(isValidMonthString('2026-12')).toBe(true);
    expect(isValidMonthString('2026-13')).toBe(false);
    expect(isValidMonthString('2026-00')).toBe(false);
    expect(isValidMonthString('abc')).toBe(false);
    expect(isValidMonthString('')).toBe(false);
    expect(isValidMonthString(null)).toBe(false);
    expect(isValidMonthString(undefined)).toBe(false);
  });
});
