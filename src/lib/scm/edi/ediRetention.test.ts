import { describe, it, expect } from 'vitest';
import {
  EDI_RAW_RETENTION_DAYS,
  EDI_RAW_RETENTION_MAX_DAYS,
  resolveRawRetentionDays,
} from './ediRetention';

describe('ediRetention', () => {
  it('상수 값이 1825여야 한다', () => {
    expect(EDI_RAW_RETENTION_DAYS).toBe(1825);
    expect(EDI_RAW_RETENTION_MAX_DAYS).toBe(3650);
  });

  it('잘못된 입력은 기본값 1825로 되돌려야 한다', () => {
    expect(resolveRawRetentionDays(undefined)).toBe(1825);
    expect(resolveRawRetentionDays('')).toBe(1825);
    expect(resolveRawRetentionDays(' ')).toBe(1825);
    expect(resolveRawRetentionDays('abc')).toBe(1825);
    expect(resolveRawRetentionDays('0')).toBe(1825);
    expect(resolveRawRetentionDays('-5')).toBe(1825);
    expect(resolveRawRetentionDays('1.5')).toBe(1825);
    expect(resolveRawRetentionDays('1e3')).toBe(1825);
    expect(resolveRawRetentionDays('09')).toBe(1825);
    expect(resolveRawRetentionDays('１２３')).toBe(1825);
  });

  it('유효한 정수 입력은 파싱된 정수를 반환해야 한다', () => {
    expect(resolveRawRetentionDays('1')).toBe(1);
    expect(resolveRawRetentionDays('365')).toBe(365);
    expect(resolveRawRetentionDays(' 30 ')).toBe(30);
    expect(resolveRawRetentionDays('3650')).toBe(3650);
  });

  it('최대 허용 일수(3650)를 초과하면 기본값 1825를 반환해야 한다', () => {
    expect(resolveRawRetentionDays('3651')).toBe(1825);
    expect(resolveRawRetentionDays('9999')).toBe(1825);
  });
});
