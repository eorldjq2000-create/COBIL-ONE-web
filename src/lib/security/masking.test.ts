import { describe, it, expect } from 'vitest';
import {
  maskResidentNumber,
  maskPhoneNumber,
  maskBankAccount,
  maskEmail,
  maskCardNumber,
} from './masking';

describe('PII Security Masking Tests', () => {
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

  it('2-4. maskPhoneNumber - . 및 () 및 공백 구분자 마스킹', () => {
    expect(maskPhoneNumber('010.1234.5678')).toBe('010-****-5678');
    expect(maskPhoneNumber('(02)123-4567')).toBe('02-****-4567');
    expect(maskPhoneNumber('(02) 123-4567')).toBe('02-****-4567');
    expect(maskPhoneNumber('010 1234 5678')).toBe('010-****-5678');
  });

  it('2-5. maskPhoneNumber - 2개 연락처 문자열 모두 마스킹', () => {
    expect(maskPhoneNumber('010-1234-5678 / 010-9876-5432')).toBe('010-****-5678 / 010-****-5432');
    expect(maskPhoneNumber('010.1234.5678, (02)987-6543')).toBe('010-****-5678, 02-****-6543');
  });

  it('2-6. maskPhoneNumber - 국제번호 +82 지원', () => {
    expect(maskPhoneNumber('+82 10-1234-5678')).toBe('+82-10-****-5678');
    expect(maskPhoneNumber('+82-10-1234-5678')).toBe('+82-10-****-5678');
    expect(maskPhoneNumber('+82 10 1234 5678')).toBe('+82-10-****-5678');
  });

  it('2-7. maskPhoneNumber - 숫자 8자리 미만은 원문 유지', () => {
    expect(maskPhoneNumber('010')).toBe('010');
    expect(maskPhoneNumber('1234567')).toBe('1234567');
    expect(maskPhoneNumber('123-456')).toBe('123-456');
  });

  describe('maskPhoneNumber - 7대 요구 테스트 케이스', () => {
    it('Case 1: +82 (0)10-1234-5678 -> +82-10-****-5678 ((0) 제거 후 계산)', () => {
      expect(maskPhoneNumber('+82 (0)10-1234-5678')).toBe('+82-10-****-5678');
    });

    it('Case 2: 010 - 1234 - 5678 / 010-9876-5432 -> 둘 다 마스킹 (구분자 양옆 공백 허용)', () => {
      expect(maskPhoneNumber('010 - 1234 - 5678 / 010-9876-5432')).toBe('010-****-5678 / 010-****-5432');
    });

    it('Case 3: 123-45-67890(사업자번호) -> 원문 유지', () => {
      expect(maskPhoneNumber('123-45-67890')).toBe('123-45-67890');
    });

    it('Case 4: 12301012345678(14자리) -> 원문 유지', () => {
      expect(maskPhoneNumber('12301012345678')).toBe('12301012345678');
    });

    it('Case 5: 010.1234.5678 / (02)123-4567 / 02-123-4567 -> 마스킹', () => {
      expect(maskPhoneNumber('010.1234.5678')).toBe('010-****-5678');
      expect(maskPhoneNumber('(02)123-4567')).toBe('02-****-4567');
      expect(maskPhoneNumber('02-123-4567')).toBe('02-****-4567');
    });

    it('Case 6: 1234567(8자리 미만) -> 원문', () => {
      expect(maskPhoneNumber('1234567')).toBe('1234567');
    });

    it('Case 7: 순수 숫자 01012345678 -> 010-****-5678', () => {
      expect(maskPhoneNumber('01012345678')).toBe('010-****-5678');
    });

    it('Case 8: +82 (10) 1234-5678 -> +82-10-****-5678', () => {
      expect(maskPhoneNumber('+82 (10) 1234-5678')).toBe('+82-10-****-5678');
    });

    it('Case 9: 010-1234-5678-9 -> 원문 유지', () => {
      expect(maskPhoneNumber('010-1234-5678-9')).toBe('010-1234-5678-9');
    });
  });

  describe('maskPhoneNumber - FIX-5 정규식 재작성 (15대 검증 케이스)', () => {
    const tableCases: [string, string][] = [
      ['0507-1234-5678', '0507-****-5678'],
      ['0505-123-4567', '0505-****-4567'],
      ['0504-1234-5678', '0504-****-5678'],
      ['문의주세요.010-1234-5678', '문의주세요.010-****-5678'],
      ['tel.01012345678', 'tel.010-****-5678'],
      ['Phone010-1234-5678', 'Phone010-****-5678'],
      ['010-1234-5678 010-9876-5432', '010-****-5678 010-****-5432'],
      ['010-1234-5678-9', '010-1234-5678-9'],
      ['123-45-67890', '123-45-67890'],
      ['12301012345678', '12301012345678'],
      ['900101-1234567', '900101-1234567'],
      ['110-123-456789', '110-123-456789'],
      ['v1.0.10-1234-5678', 'v1.0.10-1234-5678'],
      ['02-123-4567 010-1234-5678', '02-****-4567 010-****-5678'],
      ['010-1234-5678 2번', '010-****-5678 2번'],
      ['010 1234 5678', '010-****-5678'],
      ['ID 007-1234-5678', 'ID 007-1234-5678'],
    ];

    it.each(tableCases)('표 검증: %s -> %s', (input, expected) => {
      expect(maskPhoneNumber(input)).toBe(expected);
    });

    it('a0101234567@x.com -> a010-****-4567@x.com (과마스킹 허용, 원문 그대로가 아님)', () => {
      expect(maskPhoneNumber('a0101234567@x.com')).not.toBe('a0101234567@x.com');
      expect(maskPhoneNumber('a0101234567@x.com')).toBe('a010-****-4567@x.com');
    });

    it('기존 국제번호 및 구분자 케이스 유지', () => {
      expect(maskPhoneNumber('+82 (0)10-1234-5678')).toBe('+82-10-****-5678');
      expect(maskPhoneNumber('+82 (10) 1234-5678')).toBe('+82-10-****-5678');
      expect(maskPhoneNumber('(02)123-4567')).toBe('02-****-4567');
      expect(maskPhoneNumber('010.1234.5678')).toBe('010-****-5678');
    });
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

  it('4-4. maskEmail - 문자열 내 다중 이메일 처리', () => {
    expect(maskEmail('admin@cobil.kr, test@example.com')).toBe('ad***@cobil.kr, te***@example.com');
    expect(maskEmail('cs@cobil.kr / user@cobil.com')).toBe('cs***@cobil.kr / us***@cobil.com');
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
