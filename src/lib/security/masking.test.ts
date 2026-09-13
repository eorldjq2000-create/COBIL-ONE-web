import { describe, it, expect } from 'vitest';
import {
  maskResidentNumber,
  maskPhoneNumber,
  maskBankAccount,
  maskEmail,
  maskCardNumber,
} from './masking';

describe('PII Security Masking Tests (5 functions x 3 cases = 15 tests)', () => {
  // 1. maskResidentNumber
  it('1-1. maskResidentNumber - 정상값 마스킹', () => {
    expect(maskResidentNumber('900101-1234567')).toBe('900101-1******');
    expect(maskResidentNumber('9505052345678')).toBe('950505-2******');
  });

  it('1-2. maskResidentNumber - 빈 문자열 처리', () => {
    expect(maskResidentNumber('')).toBe('');
  });

  it('1-3. maskResidentNumber - 짧은 값/매칭불가 처리', () => {
    expect(maskResidentNumber('123')).toBe('123');
  });

  // 2. maskPhoneNumber
  it('2-1. maskPhoneNumber - 정상값 마스킹', () => {
    expect(maskPhoneNumber('010-1234-5678')).toBe('010-****-5678');
    expect(maskPhoneNumber('02-987-6543')).toBe('02-****-6543');
  });

  it('2-2. maskPhoneNumber - 빈 문자열 처리', () => {
    expect(maskPhoneNumber('')).toBe('');
  });

  it('2-3. maskPhoneNumber - 짧은 값/매칭불가 처리', () => {
    expect(maskPhoneNumber('010')).toBe('010');
  });

  // 3. maskBankAccount
  it('3-1. maskBankAccount - 정상값 마스킹', () => {
    expect(maskBankAccount('123-4567-8901-23')).toBe('123-****-23');
  });

  it('3-2. maskBankAccount - 빈 문자열 처리', () => {
    expect(maskBankAccount('')).toBe('');
  });

  it('3-3. maskBankAccount - 짧은 값(<=4자리) 마스킹', () => {
    expect(maskBankAccount('123')).toBe('****');
    expect(maskBankAccount('1234')).toBe('****');
  });

  // 4. maskEmail
  it('4-1. maskEmail - 정상값 마스킹', () => {
    expect(maskEmail('admin@cobil.kr')).toBe('ad***@cobil.kr');
    expect(maskEmail('cs@cobil.kr')).toBe('cs***@cobil.kr');
  });

  it('4-2. maskEmail - 빈 문자열 예외 없이 fallback 반환', () => {
    expect(maskEmail('')).toBe('***@***.***');
  });

  it('4-3. maskEmail - 짧은 값(2자 이하 로컬파트 또는 @ 누락) 처리', () => {
    expect(maskEmail('a@cobil.kr')).toBe('a***@cobil.kr');
    expect(maskEmail('invalid-email')).toBe('***@***.***');
  });

  // 5. maskCardNumber
  it('5-1. maskCardNumber - 정상값 마스킹', () => {
    expect(maskCardNumber('1234-5678-9012-3456')).toBe('1234-****-****-3456');
  });

  it('5-2. maskCardNumber - 빈 문자열 처리', () => {
    expect(maskCardNumber('')).toBe('');
  });

  it('5-3. maskCardNumber - 짧은 값/매칭불가 처리', () => {
    expect(maskCardNumber('1234')).toBe('1234');
  });
});
