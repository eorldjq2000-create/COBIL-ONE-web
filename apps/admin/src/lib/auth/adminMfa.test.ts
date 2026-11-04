import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  base32Encode,
  base32Decode,
  generateTotpSecret,
  generateOtpAuthUri,
  generateTotpToken,
  matchTotpStep,
  isAdminMfaConfigured,
  encryptMfaSecret,
  decryptMfaSecret,
  generateBackupCode,
  generateBackupCodes,
  hashBackupCode,
} from './adminMfa';

describe('adminMfa Base32 & TOTP', () => {
  // RFC 6238 Appendix B: Seed = ASCII "12345678901234567890" (20 bytes)
  const rfcAsciiSeed = '12345678901234567890';
  const rfcBase32Secret = base32Encode(Buffer.from(rfcAsciiSeed, 'ascii'));

  it('Base32 encode & decode roundtrip', () => {
    const originalBuf = Buffer.from('hello-admin-mfa-test-bytes', 'utf8');
    const encoded = base32Encode(originalBuf);
    const decoded = base32Decode(encoded);
    expect(decoded.toString('utf8')).toBe('hello-admin-mfa-test-bytes');
  });

  it('RFC 6238 Appendix B TOTP test vectors (SHA1, 6 digits)', () => {
    // T = 59s -> step = 1 -> OTP 287082
    const step59 = Math.floor(59 / 30);
    expect(generateTotpToken(rfcBase32Secret, step59)).toBe('287082');

    // T = 1111111109s -> OTP 081804
    const step1109 = Math.floor(1111111109 / 30);
    expect(generateTotpToken(rfcBase32Secret, step1109)).toBe('081804');

    // T = 1111111111s -> OTP 050471
    const step1111 = Math.floor(1111111111 / 30);
    expect(generateTotpToken(rfcBase32Secret, step1111)).toBe('050471');

    // T = 1234567890s -> OTP 005924
    const step1234 = Math.floor(1234567890 / 30);
    expect(generateTotpToken(rfcBase32Secret, step1234)).toBe('005924');

    // T = 2000000000s -> OTP 279037
    const step2000 = Math.floor(2000000000 / 30);
    expect(generateTotpToken(rfcBase32Secret, step2000)).toBe('279037');
  });

  it('matchTotpStep: allows ±1 step, rejects ±2 steps, returns matched step', () => {
    const fixedNowMs = 1234567890 * 1000;
    const currentStep = Math.floor(fixedNowMs / 1000 / 30);

    const tokenExact = generateTotpToken(rfcBase32Secret, currentStep);
    const tokenMinus1 = generateTotpToken(rfcBase32Secret, currentStep - 1);
    const tokenPlus1 = generateTotpToken(rfcBase32Secret, currentStep + 1);
    const tokenMinus2 = generateTotpToken(rfcBase32Secret, currentStep - 2);
    const tokenPlus2 = generateTotpToken(rfcBase32Secret, currentStep + 2);

    expect(matchTotpStep(rfcBase32Secret, tokenExact, fixedNowMs, 1)).toBe(currentStep);
    expect(matchTotpStep(rfcBase32Secret, tokenMinus1, fixedNowMs, 1)).toBe(currentStep - 1);
    expect(matchTotpStep(rfcBase32Secret, tokenPlus1, fixedNowMs, 1)).toBe(currentStep + 1);

    expect(matchTotpStep(rfcBase32Secret, tokenMinus2, fixedNowMs, 1)).toBeNull();
    expect(matchTotpStep(rfcBase32Secret, tokenPlus2, fixedNowMs, 1)).toBeNull();
  });

  it('matchTotpStep: rejects invalid code format (not 6 digits)', () => {
    const fixedNowMs = 1234567890 * 1000;
    expect(matchTotpStep(rfcBase32Secret, '12345', fixedNowMs)).toBeNull();
    expect(matchTotpStep(rfcBase32Secret, '1234567', fixedNowMs)).toBeNull();
    expect(matchTotpStep(rfcBase32Secret, 'abcdef', fixedNowMs)).toBeNull();
    expect(matchTotpStep(rfcBase32Secret, '', fixedNowMs)).toBeNull();
  });

  it('generateOtpAuthUri: generates compliant URI with issuer and account name', () => {
    const uri = generateOtpAuthUri('admin@cobil.kr', 'COBIL-ADMIN', rfcBase32Secret);
    expect(uri).toContain('otpauth://totp/COBIL-ADMIN:admin%40cobil.kr');
    expect(uri).toContain(`secret=${rfcBase32Secret}`);
    expect(uri).toContain('issuer=COBIL-ADMIN');
    expect(uri).toContain('algorithm=SHA1');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });

  it('generateTotpSecret returns 32-character Base32 string (160 bits)', () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBe(32);
    expect(/^[A-Z2-7]+$/.test(secret)).toBe(true);
  });
});

describe('adminMfa AES-256-GCM Encryption', () => {
  const originalEnv = process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  const validSecret32 = '0123456789abcdef0123456789abcdef'; // 32 chars

  beforeEach(() => {
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = validSecret32;
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.ADMIN_MFA_ENCRYPTION_SECRET = originalEnv;
    } else {
      delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
    }
  });

  it('encrypt and decrypt roundtrip successfully', () => {
    const plain = 'TEST_TOTP_SECRET_BASE32_VALUE';
    const encrypted = encryptMfaSecret(plain);
    expect(encrypted.split(':').length).toBe(3);
    const decrypted = decryptMfaSecret(encrypted);
    expect(decrypted).toBe(plain);
  });

  it('throws ADMIN_MFA_NOT_CONFIGURED when secret is missing', () => {
    delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
    expect(isAdminMfaConfigured()).toBe(false);
    expect(() => encryptMfaSecret('secret')).toThrow('ADMIN_MFA_NOT_CONFIGURED');
    expect(() => decryptMfaSecret('aa:bb:cc')).toThrow('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('throws ADMIN_MFA_NOT_CONFIGURED when secret is less than 32 chars (31 chars)', () => {
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = '0123456789012345678901234567890'; // 31 chars
    expect(isAdminMfaConfigured()).toBe(false);
    expect(() => encryptMfaSecret('secret')).toThrow('ADMIN_MFA_NOT_CONFIGURED');
    expect(() => decryptMfaSecret('aa:bb:cc')).toThrow('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('throws ADMIN_MFA_DECRYPT_FAILED when ciphertext auth tag is tampered', () => {
    const plain = 'VERY_SECRET_KEY';
    const encrypted = encryptMfaSecret(plain);
    const [ivHex, authTagHex, cipherHex] = encrypted.split(':');
    // Tamper 1 character of auth tag
    const tamperedTag = (authTagHex[0] === 'a' ? 'b' : 'a') + authTagHex.slice(1);
    const tamperedPayload = `${ivHex}:${tamperedTag}:${cipherHex}`;
    expect(() => decryptMfaSecret(tamperedPayload)).toThrow('ADMIN_MFA_DECRYPT_FAILED');
  });

  it('throws ADMIN_MFA_DECRYPT_FAILED on plaintext or non-3-part input (no plaintext fallback)', () => {
    expect(() => decryptMfaSecret('plaintext_secret_without_colons')).toThrow('ADMIN_MFA_DECRYPT_FAILED');
    expect(() => decryptMfaSecret('part1:part2')).toThrow('ADMIN_MFA_DECRYPT_FAILED');
    expect(() => decryptMfaSecret('')).toThrow('ADMIN_MFA_DECRYPT_FAILED');
  });

  it('throws ADMIN_MFA_DECRYPT_FAILED when decrypted with a different key', () => {
    const plain = 'MY_MASTER_SECRET';
    const encrypted = encryptMfaSecret(plain);
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = 'different_secret_key_32chars_long!';
    expect(() => decryptMfaSecret(encrypted)).toThrow('ADMIN_MFA_DECRYPT_FAILED');
  });
});

describe('adminMfa Backup Codes', () => {
  it('generateBackupCode: 10 chars, excludes confusing chars (0, O, 1, I)', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateBackupCode();
      expect(code.length).toBe(10);
      expect(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/.test(code)).toBe(true);
      expect(code).not.toMatch(/[01OI]/);
    }
  });

  it('generateBackupCodes: generates exactly 10 codes by default', () => {
    const codes = generateBackupCodes();
    expect(codes.length).toBe(10);
    const unique = new Set(codes);
    expect(unique.size).toBe(10);
  });

  it('hashBackupCode: normalizes lower-case and whitespace, produces sha256 hex', () => {
    const raw = '23456789ab';
    const upper = '23456789AB';
    const withSpaces = '  23456789ab  ';

    const hashRaw = hashBackupCode(raw);
    const hashUpper = hashBackupCode(upper);
    const hashSpaces = hashBackupCode(withSpaces);

    expect(hashRaw).toBe(hashUpper);
    expect(hashRaw).toBe(hashSpaces);
    expect(hashRaw.length).toBe(64);
  });
});
