import { describe, it, expect } from 'vitest';
import {
  signPreCookie,
  verifyPreCookie,
  serializeDriverSessionCookie,
  serializePreCookie,
  clearDriverCookies,
  DRIVER_SESSION_COOKIE_NAME,
  DRIVER_PRE_COOKIE_NAME,
  DriverLinkForPreCookie,
} from './driverCookies';

describe('driverCookies', () => {
  const secret = 'driver-link-secret-test-key-32chars!!';
  const linkId = 'a1b2c3d4e5f60718';
  const preEpoch = 0;
  const nowMs = 1_000_000_000_000;

  describe('signPreCookie & verifyPreCookie', () => {
    const link: DriverLinkForPreCookie = {
      id: linkId,
      pre_epoch: preEpoch,
      token_consumed_at: null,
    };

    it('같은 입력 → 검증 통과', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const ok = verifyPreCookie(secret, cookie, link, nowMs);
      expect(ok).toBe(true);
    });

    it('nonce 변조 시 거부', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const parts = cookie.split('.');
      parts[1] = 'tampered_nonce_value';
      expect(verifyPreCookie(secret, parts.join('.'), link, nowMs)).toBe(false);
    });

    it('exp 변조 시 거부', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const parts = cookie.split('.');
      parts[2] = String(Number(parts[2]) + 10);
      expect(verifyPreCookie(secret, parts.join('.'), link, nowMs)).toBe(false);
    });

    it('linkId 불일치 시 거부', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const otherLink = { ...link, id: 'different_link_id' };
      expect(verifyPreCookie(secret, cookie, otherLink, nowMs)).toBe(false);
    });

    it('pre_epoch 다르면 거부 (재발급/인증 후 이전 칸 무효)', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const updatedLink = { ...link, pre_epoch: preEpoch + 1 };
      expect(verifyPreCookie(secret, cookie, updatedLink, nowMs)).toBe(false);
    });

    it('exp 1초 지남 거부', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const parts = cookie.split('.');
      const expSec = Number(parts[2]);
      // expSec * 1000 - 1 ms 시점은 통과
      expect(verifyPreCookie(secret, cookie, link, expSec * 1000 - 1)).toBe(true);
      // expSec * 1000 ms 시점 (exp <= now) 거부
      expect(verifyPreCookie(secret, cookie, link, expSec * 1000)).toBe(false);
      // expSec + 1초 지난 시점 거부
      expect(verifyPreCookie(secret, cookie, link, (expSec + 1) * 1000)).toBe(false);
    });

    it('길이 다른 서명 예외 없이 거부 (timingSafeEqual)', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const parts = cookie.split('.');
      parts[3] = parts[3].slice(0, 10); // 짧은 서명
      expect(() => verifyPreCookie(secret, parts.join('.'), link, nowMs)).not.toThrow();
      expect(verifyPreCookie(secret, parts.join('.'), link, nowMs)).toBe(false);
    });

    it('token_consumed_at 있으면 거부 (토큰 소모 후 칸 무효)', () => {
      const cookie = signPreCookie(secret, linkId, preEpoch, nowMs);
      const consumedLink = { ...link, token_consumed_at: nowMs };
      expect(verifyPreCookie(secret, cookie, consumedLink, nowMs)).toBe(false);
    });
  });

  describe('쿠키 속성 및 이름 검증', () => {
    it('세션 쿠키: __Secure-cobil_drv, Path=/driver, HttpOnly, Secure, SameSite=Strict (__Host- 아님)', () => {
      const header = serializeDriverSessionCookie('sess-val', 86400);
      expect(header).toContain(`${DRIVER_SESSION_COOKIE_NAME}=sess-val`);
      expect(header).toContain('Path=/driver');
      expect(header).toContain('HttpOnly');
      expect(header).toContain('Secure');
      expect(header).toContain('SameSite=Strict');
      expect(header).toContain('Max-Age=86400');
      expect(header).not.toContain('__Host-');
    });

    it('사전 칸 쿠키: __Secure-cobil_drv_pre, Path=/driver, HttpOnly, Secure, SameSite=Strict', () => {
      const header = serializePreCookie('pre-val');
      expect(header).toContain(`${DRIVER_PRE_COOKIE_NAME}=pre-val`);
      expect(header).toContain('Path=/driver');
      expect(header).toContain('HttpOnly');
      expect(header).toContain('Secure');
      expect(header).toContain('SameSite=Strict');
      expect(header).toContain('Max-Age=600');
      expect(header).not.toContain('__Host-');
    });

    it('clearDriverCookies: 두 쿠키 Max-Age=0 삭제 헤더 반환', () => {
      const headers = clearDriverCookies();
      expect(headers).toHaveLength(2);
      expect(headers[0]).toBe(`${DRIVER_SESSION_COOKIE_NAME}=; Path=/driver; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
      expect(headers[1]).toBe(`${DRIVER_PRE_COOKIE_NAME}=; Path=/driver; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
    });

    it('내부 앱 쿠키 이름과 겹침 0', () => {
      const internalCookieNames = ['session', 'session_token', 'cobil_auth_token'];
      expect(internalCookieNames).not.toContain(DRIVER_SESSION_COOKIE_NAME);
      expect(internalCookieNames).not.toContain(DRIVER_PRE_COOKIE_NAME);
    });
  });
});
