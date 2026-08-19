import { describe, it, expect } from 'vitest';
import {
  base32Encode,
  base32Decode,
  generateTotpSecret,
  generateOtpAuthUri,
  generateTotpToken,
  verifyTotpToken,
} from './totp';

describe('TOTP Utility (RFC 6238 / RFC 4648)', () => {
  it('Base32 인코딩 및 디코딩이 정확히 왕복해야 한다', () => {
    const original = Buffer.from('COBIL-ONE-2026-SECRET', 'utf8');
    const encoded = base32Encode(original);
    const decoded = base32Decode(encoded);
    expect(decoded.toString('utf8')).toBe('COBIL-ONE-2026-SECRET');
  });

  it('generateTotpSecret은 32글자의 유효한 Base32 문자열을 생성해야 한다', () => {
    const secret = generateTotpSecret();
    expect(secret).toHaveLength(32);
    expect(/^[A-Z2-7]+$/.test(secret)).toBe(true);
  });

  it('generateOtpAuthUri는 올바른 형식의 otpauth:// URI를 반환해야 한다', () => {
    const uri = generateOtpAuthUri('test@cobil.com', 'COBIL-ONE', 'JBSWY3DPEHPK3PXP');
    expect(uri).toContain('otpauth://totp/COBIL-ONE:test%40cobil.com');
    expect(uri).toContain('secret=JBSWY3DPEHPK3PXP');
    expect(uri).toContain('issuer=COBIL-ONE');
  });

  it('현재 시점의 TOTP 토큰을 정확히 생성하고 검증할 수 있어야 한다', () => {
    const secret = generateTotpSecret();
    const now = Math.floor(Date.now() / 1000);
    const counter = Math.floor(now / 30);
    const token = generateTotpToken(secret, counter);

    expect(token).toHaveLength(6);
    expect(/^\d{6}$/.test(token)).toBe(true);

    const isValid = verifyTotpToken(secret, token);
    expect(isValid).toBe(true);
  });

  it('잘못된 토큰이나 길이가 다른 토큰은 실패해야 한다', () => {
    const secret = generateTotpSecret();
    expect(verifyTotpToken(secret, '000000')).toBe(false);
    expect(verifyTotpToken(secret, '12345')).toBe(false);
    expect(verifyTotpToken(secret, '1234567')).toBe(false);
  });

  it('±30초(1 윈도우) 오차 내의 토큰도 검증을 통과해야 한다', () => {
    const secret = generateTotpSecret();
    const now = Math.floor(Date.now() / 1000);
    const currentCounter = Math.floor(now / 30);

    // 30초 전 생성된 토큰
    const pastToken = generateTotpToken(secret, currentCounter - 1);
    expect(verifyTotpToken(secret, pastToken, 1)).toBe(true);

    // 30초 후 생성된 토큰
    const futureToken = generateTotpToken(secret, currentCounter + 1);
    expect(verifyTotpToken(secret, futureToken, 1)).toBe(true);

    // 60초 전 생성된 토큰 (window=1 초과)
    const tooOldToken = generateTotpToken(secret, currentCounter - 2);
    expect(verifyTotpToken(secret, tooOldToken, 1)).toBe(false);
  });
});
