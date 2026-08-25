import { describe, it, expect } from 'vitest';
import {
  maskResidentNumber,
  maskPhoneNumber,
  maskBankAccount,
  maskEmail,
  maskCardNumber,
} from './masking';

describe('PII Security Masking Core Tests', () => {
  it('1. 주민등록번호 뒤 6자리가 마스킹된다', () => {
    expect(maskResidentNumber('900101-1234567')).toBe('900101-1******');
    expect(maskResidentNumber('9505052345678')).toBe('950505-2******');
  });

  it('2. 전화번호 가운데 3~4자리가 마스킹된다', () => {
    expect(maskPhoneNumber('010-1234-5678')).toBe('010-****-5678');
    expect(maskPhoneNumber('02-987-6543')).toBe('02-****-6543');
  });

  it('3. 은행 계좌번호 중간 번호가 마스킹된다', () => {
    expect(maskBankAccount('123-4567-8901-23')).toBe('123-****-23');
  });

  it('4. 이메일 주소의 로컬 파트 앞 2자리만 노출되고 마스킹된다', () => {
    expect(maskEmail('admin@cobil.kr')).toBe('ad***@cobil.kr');
    expect(maskEmail('cs@cobil.kr')).toBe('cs***@cobil.kr');
  });

  it('5. 신용카드 번호 중간 8자리가 마스킹된다', () => {
    expect(maskCardNumber('1234-5678-9012-3456')).toBe('1234-****-****-3456');
  });
});
