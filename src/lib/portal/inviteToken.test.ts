import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  generateInviteToken,
  isValidInviteToken,
  assertValidInviteToken,
  hashInviteToken,
  parseInviteTokenFromFragment,
  generateConfirmCode,
  normalizeConfirmCode,
  hashConfirmCode,
  verifyConfirmCode,
  buildInviteLink,
} from './inviteToken';
import { PortalError } from './portalEmail';

describe('inviteToken (§2-3, §2-4, §9-B 11, §9-C V11)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('token format and validation (§9-C V11)', () => {
    it('generates valid 43-character base64url token', () => {
      const token = generateInviteToken();
      expect(token.length).toBe(43);
      expect(isValidInviteToken(token)).toBe(true);
      expect(() => assertValidInviteToken(token)).not.toThrow();
    });

    it('rejects invalid token lengths, padding, whitespace and symbols (§9-C V11)', () => {
      const valid43 = 'A'.repeat(43);
      expect(isValidInviteToken(valid43)).toBe(true);

      expect(isValidInviteToken('A'.repeat(42))).toBe(false); // 42 chars
      expect(isValidInviteToken(valid43 + '=')).toBe(false); // 44 chars with '='
      expect(isValidInviteToken('A'.repeat(41) + '+B')).toBe(false); // '+'
      expect(isValidInviteToken('A'.repeat(41) + '/B')).toBe(false); // '/'
      expect(isValidInviteToken(` ${valid43}`)).toBe(false); // leading space (no trim)
      expect(isValidInviteToken(`${valid43} `)).toBe(false); // trailing space
      expect(isValidInviteToken('Ａ'.repeat(43))).toBe(false); // full-width unicode
      expect(isValidInviteToken('A'.repeat(40) + '%2D')).toBe(false); // URL-encoded
    });

    it('hashes valid token and extracts from fragment', () => {
      const token = generateInviteToken();
      const hash = hashInviteToken(token);
      expect(hash.length).toBe(64); // sha256 hex

      const fromHash = parseInviteTokenFromFragment(`#t=${token}`);
      expect(fromHash).toBe(token);

      const fromPlain = parseInviteTokenFromFragment(`t=${token}`);
      expect(fromPlain).toBe(token);

      expect(() => parseInviteTokenFromFragment('#invalid=123')).toThrow(PortalError);
    });
  });

  describe('confirmation code (§9-B 7)', () => {
    it('generates 6-digit zero-padded confirmation code', () => {
      const code = generateConfirmCode();
      expect(code.length).toBe(6);
      expect(/^\d{6}$/.test(code)).toBe(true);
    });

    it('normalizes full-width digits and rejects invalid formats (§9-B 7)', () => {
      expect(normalizeConfirmCode('１２３４５６')).toBe('123456');
      expect(normalizeConfirmCode('  654321  ')).toBe('654321');

      expect(() => normalizeConfirmCode('12345')).toThrow(PortalError); // 5 digits
      expect(() => normalizeConfirmCode('1234567')).toThrow(PortalError); // 7 digits
      expect(() => normalizeConfirmCode('12a456')).toThrow(PortalError); // alphanumeric
    });

    it('verifies code with timingSafeEqual hash comparison', () => {
      const code = '123456';
      const hash = hashConfirmCode(code);

      expect(verifyConfirmCode('123456', hash)).toBe(true);
      expect(verifyConfirmCode('１２３４５６', hash)).toBe(true);
      expect(verifyConfirmCode('000000', hash)).toBe(false);
      expect(verifyConfirmCode('invalid', hash)).toBe(false);
    });
  });

  describe('buildInviteLink (§2-4, §9-B 11)', () => {
    const validToken = 'A'.repeat(43);

    it('builds link with PUBLIC_APP_URL and resolved language', () => {
      process.env.PUBLIC_APP_URL = 'https://cobilone.cobil.kr';
      process.env.VERCEL_ENV = 'production';

      const linkKo = buildInviteLink(validToken, 'ko');
      expect(linkKo).toBe(`https://cobilone.cobil.kr/ko/portal/accept#t=${validToken}`);

      const linkEn = buildInviteLink(validToken, 'en');
      expect(linkEn).toBe(`https://cobilone.cobil.kr/en/portal/accept#t=${validToken}`);

      // Unsupported language falls back to 'ko'
      const linkFallback = buildInviteLink(validToken, 'xx');
      expect(linkFallback).toBe(`https://cobilone.cobil.kr/ko/portal/accept#t=${validToken}`);
    });

    it('throws 500 CONFIG_PUBLIC_APP_URL on missing or malformed URL (§2-4, §9-B 11)', () => {
      delete process.env.PUBLIC_APP_URL;
      expect(() => buildInviteLink(validToken)).toThrow(PortalError);

      try {
        buildInviteLink(validToken);
      } catch (err: unknown) {
        expect((err as PortalError).code).toBe('CONFIG_PUBLIC_APP_URL');
        expect((err as PortalError).status).toBe(500);
      }

      // Path disallowed
      expect(() => buildInviteLink(validToken, 'ko', 'https://cobilone.cobil.kr/subpath')).toThrow(PortalError);
      // Query disallowed
      expect(() => buildInviteLink(validToken, 'ko', 'https://cobilone.cobil.kr?foo=bar')).toThrow(PortalError);
      // Fragment disallowed
      expect(() => buildInviteLink(validToken, 'ko', 'https://cobilone.cobil.kr#hash')).toThrow(PortalError);
    });

    it('rejects HTTP protocol for production domain (§2-4, §9-B 11)', () => {
      process.env.VERCEL_ENV = 'production';
      expect(() => buildInviteLink(validToken, 'ko', 'http://cobilone.cobil.kr')).toThrow(PortalError);
    });

    it('rejects unallowed hosts (§2-4, §9-B 11)', () => {
      process.env.VERCEL_ENV = 'production';
      expect(() => buildInviteLink(validToken, 'ko', 'https://evil.com')).toThrow(PortalError);
    });

    it('allows localhost with http in development', () => {
      process.env.VERCEL_ENV = 'development';
      const link = buildInviteLink(validToken, 'ko', 'http://localhost:3000');
      expect(link).toBe(`http://localhost:3000/ko/portal/accept#t=${validToken}`);
    });
  });
});
