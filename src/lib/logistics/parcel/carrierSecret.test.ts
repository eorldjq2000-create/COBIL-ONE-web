import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encryptCarrierKey } from '@/lib/scm/carriers/config';
import { decryptCarrierKeyStrict } from './carrierSecret';

const TEST_SECRET = 'test-master-secret-key-1234567890';

describe('carrierSecret: decryptCarrierKeyStrict', () => {
  const originalEnv = process.env.CARRIER_ENCRYPTION_SECRET;

  beforeEach(() => {
    process.env.CARRIER_ENCRYPTION_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    process.env.CARRIER_ENCRYPTION_SECRET = originalEnv;
  });

  it('encryptCarrierKey로 암호화한 문자열 왕복 복호화 성공', () => {
    const plain = 'secret_api_key_parcel_2026';
    const encrypted = encryptCarrierKey(plain);
    expect(encrypted).toContain(':');
    const decrypted = decryptCarrierKeyStrict(encrypted, TEST_SECRET);
    expect(decrypted).toBe(plain);
  });

  it('평문(콜론 없음) 입력 시 예외 발생 (평문 통과 없음)', () => {
    expect(() => decryptCarrierKeyStrict('plain_text_without_colons', TEST_SECRET)).toThrow();
  });

  it('2분할 입력 시 예외 발생', () => {
    expect(() => decryptCarrierKeyStrict('part1:part2', TEST_SECRET)).toThrow();
  });

  it('4분할 입력 시 예외 발생', () => {
    expect(() => decryptCarrierKeyStrict('p1:p2:p3:p4', TEST_SECRET)).toThrow();
  });

  it('인증 태그(authTag) 변조 시 예외 발생', () => {
    const encrypted = encryptCarrierKey('original_secret');
    const parts = encrypted.split(':');
    // 태그의 마지막 2자리 변경
    const tamperedTag = parts[1].slice(0, 30) + (parts[1].endsWith('00') ? 'ff' : '00');
    const tampered = `${parts[0]}:${tamperedTag}:${parts[2]}`;
    expect(() => decryptCarrierKeyStrict(tampered, TEST_SECRET)).toThrow();
  });

  it('암호문(ciphertext) 변조 시 예외 발생', () => {
    const encrypted = encryptCarrierKey('original_secret');
    const parts = encrypted.split(':');
    const tamperedCipher = parts[2].slice(0, -2) + (parts[2].endsWith('00') ? 'ff' : '00');
    const tampered = `${parts[0]}:${parts[1]}:${tamperedCipher}`;
    expect(() => decryptCarrierKeyStrict(tampered, TEST_SECRET)).toThrow();
  });

  it('다른 masterSecret으로 복호화 시도 시 예외 발생', () => {
    const encrypted = encryptCarrierKey('my_secret');
    expect(() => decryptCarrierKeyStrict(encrypted, 'wrong-secret-999999999999')).toThrow();
  });

  it('비정상 hex 입력 시 예외 발생', () => {
    const notHexIv = 'not_a_valid_hex_string_32_chars!';
    const notHexTag = 'not_a_valid_hex_string_32_chars!';
    expect(() => decryptCarrierKeyStrict(`${notHexIv}:${notHexTag}:1234`, TEST_SECRET)).toThrow();
  });
});
