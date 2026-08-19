import { describe, it, expect } from 'vitest';
import { isAllowedOrigin } from '@/lib/security';

describe('security/isAllowedOrigin', () => {
  it('allows exact cobil.kr and subdomains', () => {
    expect(isAllowedOrigin('https://cobil.kr')).toBe(true);
    expect(isAllowedOrigin('https://app.cobil.kr')).toBe(true);
    expect(isAllowedOrigin('http://sub.admin.cobil.kr:3000')).toBe(true);
  });

  it('allows vercel.app and localhost', () => {
    expect(isAllowedOrigin('https://my-app.vercel.app')).toBe(true);
    expect(isAllowedOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:3000')).toBe(true);
  });

  it('rejects malicious subdomains and fake domain prefixes', () => {
    expect(isAllowedOrigin('https://cobil.kr.attacker.com')).toBe(false);
    expect(isAllowedOrigin('https://evilcobil.kr')).toBe(false);
    expect(isAllowedOrigin('https://fake-vercel.app.hacker.io')).toBe(false);
    expect(isAllowedOrigin('invalid-url')).toBe(false);
    expect(isAllowedOrigin(null)).toBe(false);
  });
});
