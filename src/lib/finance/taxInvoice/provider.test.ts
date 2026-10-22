import { describe, it, expect } from 'vitest';
import { isCorpNum, isMgtKey, isMemo, failOf, invalidInput } from './provider';

describe('provider helpers', () => {
  it('isCorpNum validates exactly 10 digits', () => {
    expect(isCorpNum('1234567890')).toBe(true);
    expect(isCorpNum('123456789')).toBe(false); // 9 digits
    expect(isCorpNum('12345678901')).toBe(false); // 11 digits
    expect(isCorpNum('12345 7890')).toBe(false); // space
    expect(isCorpNum('123-45-67890')).toBe(false); // hyphen
    expect(isCorpNum('１２３４５６７８９０')).toBe(false); // full-width
    expect(isCorpNum('')).toBe(false);
    expect(isCorpNum(1234567890)).toBe(false); // number type
    expect(isCorpNum(null)).toBe(false);
    expect(isCorpNum(undefined)).toBe(false);
  });

  it('isMgtKey validates 1 to 24 chars of alphanum and hyphen', () => {
    expect(isMgtKey('TI-202610-00001')).toBe(true);
    expect(isMgtKey('A'.repeat(24))).toBe(true);
    expect(isMgtKey('1')).toBe(true);
    expect(isMgtKey('A'.repeat(25))).toBe(false);
    expect(isMgtKey('')).toBe(false);
    expect(isMgtKey('TI_202610')).toBe(false); // underscore forbidden
    expect(isMgtKey('관리번호')).toBe(false); // korean
    expect(isMgtKey('TI 0001')).toBe(false); // space
    expect(isMgtKey(null)).toBe(false);
  });

  it('isMemo validates 1 to 100 non-control chars', () => {
    expect(isMemo('A')).toBe(true);
    expect(isMemo('A'.repeat(100))).toBe(true);
    expect(isMemo('')).toBe(false);
    expect(isMemo('A'.repeat(101))).toBe(false);
    expect(isMemo('line1\nline2')).toBe(false);
    expect(isMemo('null\u0000char')).toBe(false);
    expect(isMemo(12345)).toBe(false);
  });

  it('failOf sets null for omitted extra fields without undefined keys', () => {
    const fail = failOf('INVALID_INPUT', false, '오류 메시지');
    expect(fail).toEqual({
      ok: false,
      retryable: false,
      code: 'INVALID_INPUT',
      message: '오류 메시지',
      retryAfterSec: null,
      vendorCode: null,
    });
    const serialized = JSON.stringify(fail);
    expect(serialized).toContain('"retryAfterSec":null');
    expect(serialized).toContain('"vendorCode":null');
  });

  it('invalidInput returns standardized message', () => {
    const fail = invalidInput('mgtKey');
    expect(fail.ok).toBe(false);
    expect(fail.retryable).toBe(false);
    expect(fail.code).toBe('INVALID_INPUT');
    expect(fail.message).toBe('입력값이 올바르지 않습니다: mgtKey');
  });
});
