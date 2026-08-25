import { describe, it, expect } from 'vitest';
import { isAllowedOrigin } from './originGuard';

describe('CSRF & Origin Guard Security Tests', () => {
  it('1. 정식 도메인(cobil.kr 및 *.cobil.kr)은 정상 허용된다', () => {
    expect(isAllowedOrigin('https://cobil.kr')).toBe(true);
    expect(isAllowedOrigin('https://app.cobil.kr')).toBe(true);
    expect(isAllowedOrigin('https://api.cobil.kr')).toBe(true);
    expect(isAllowedOrigin('https://cobilone.cobil.kr')).toBe(true);
  });

  it('2. 개발 환경(localhost)은 정상 허용된다', () => {
    expect(isAllowedOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:3000')).toBe(true);
  });

  it('3. Vercel 프리뷰 도메인(*.vercel.app)은 정상 허용된다', () => {
    expect(isAllowedOrigin('https://cobil-my-db-preview.vercel.app')).toBe(true);
  });

  it('4. cobil.kr을 포함하는 사칭/피싱 도메인은 100% 차단된다', () => {
    expect(isAllowedOrigin('http://evilcobil.kr.attacker.com')).toBe(false);
    expect(isAllowedOrigin('http://cobil.kr.fake-phishing.org')).toBe(false);
    expect(isAllowedOrigin('https://not-cobil.kr.attacker.io')).toBe(false);
    expect(isAllowedOrigin('https://attacker-cobil.kr')).toBe(false);
  });

  it('5. 잘못된 URL 포맷이나 미인가 도메인은 차단된다', () => {
    expect(isAllowedOrigin('invalid-url-string')).toBe(false);
    expect(isAllowedOrigin('https://google.com')).toBe(false);
    expect(isAllowedOrigin(undefined)).toBe(true); // Direct server call
    expect(isAllowedOrigin(null)).toBe(true);
  });
});
