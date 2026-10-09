import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  normalizePortalEmail,
  isValidPortalEmail,
  hashPortalEmail,
  PortalError,
} from './portalEmail';

describe('portalEmail (§2-5, §9-B 17)', () => {
  it('normalizes uppercase, leading/trailing whitespace, and full-width Unicode characters', () => {
    // §9-B 17: ' Kim@Dara.co.kr ', 'KIM@DARA.CO.KR', 'ｋｉｍ@dara.co.kr'
    const e1 = normalizePortalEmail(' Kim@Dara.co.kr ');
    const e2 = normalizePortalEmail('KIM@DARA.CO.KR');
    const e3 = normalizePortalEmail('ｋｉｍ@dara.co.kr');

    expect(e1).toBe('kim@dara.co.kr');
    expect(e2).toBe('kim@dara.co.kr');
    expect(e3).toBe('kim@dara.co.kr');
  });

  it('rejects non-ASCII characters such as Korean and Cyrillic homoglyphs (§9-B 17)', () => {
    // Korean
    expect(() => normalizePortalEmail('김@dara.co.kr')).toThrow(PortalError);
    try {
      normalizePortalEmail('김@dara.co.kr');
    } catch (err: unknown) {
      expect((err as PortalError).code).toBe('INVALID_EMAIL');
      expect((err as PortalError).status).toBe(400);
    }

    // Cyrillic small letter 'a' (U+0430) instead of ASCII 'a'
    const cyrillicEmail = '\u0430@dara.co.kr';
    expect(() => normalizePortalEmail(cyrillicEmail)).toThrow(PortalError);
  });

  it('validates email length boundary at 254 characters', () => {
    const domain = '@example.com';
    const local242 = 'a'.repeat(254 - domain.length);
    const validEmail = `${local242}${domain}`;
    expect(validEmail.length).toBe(254);
    expect(normalizePortalEmail(validEmail)).toBe(validEmail);

    const local243 = 'a'.repeat(255 - domain.length);
    const invalidEmail = `${local243}${domain}`;
    expect(invalidEmail.length).toBe(255);
    expect(() => normalizePortalEmail(invalidEmail)).toThrow(PortalError);
  });

  it('rejects invalid email formats and types', () => {
    expect(() => normalizePortalEmail('')).toThrow(PortalError);
    expect(() => normalizePortalEmail('   ')).toThrow(PortalError);
    expect(() => normalizePortalEmail(null)).toThrow(PortalError);
    expect(() => normalizePortalEmail(123)).toThrow(PortalError);
    expect(() => normalizePortalEmail('nodomain@')).toThrow(PortalError);
    expect(() => normalizePortalEmail('@nodomain.com')).toThrow(PortalError);
    expect(() => normalizePortalEmail('two@at@signs.com')).toThrow(PortalError);
    expect(() => normalizePortalEmail('nodot@domain')).toThrow(PortalError);
    expect(() => normalizePortalEmail('leadingdot@.domain.com')).toThrow(PortalError);
  });

  it('does NOT perform prohibited normalizations (+tag or dot removal)', () => {
    const emailWithDotAndTag = 'john.doe+portal@company.co.kr';
    expect(normalizePortalEmail(emailWithDotAndTag)).toBe('john.doe+portal@company.co.kr');
  });

  it('isValidPortalEmail returns boolean without throwing', () => {
    expect(isValidPortalEmail('user@domain.com')).toBe(true);
    expect(isValidPortalEmail('invalid-email')).toBe(false);
  });

  it('hashes normalized email with sha256 hex digest', () => {
    const email = 'user@example.com';
    const expectedHash = crypto.createHash('sha256').update(email).digest('hex');
    expect(hashPortalEmail(email)).toBe(expectedHash);
  });
});
