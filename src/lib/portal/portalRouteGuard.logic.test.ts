import { describe, it, expect } from 'vitest';
import {
  isPortalPagePath,
  isPortalApiUrl,
  portalLoginPath,
  shouldSignOutInternalSession,
} from './portalRouteGuard.logic';

describe('portalRouteGuard.logic', () => {
  describe('isPortalPagePath', () => {
    it('포털 화면 경로를 올바르게 판정한다', () => {
      expect(isPortalPagePath('/ko/portal')).toBe(true);
      expect(isPortalPagePath('/ko/portal/login')).toBe(true);
      expect(isPortalPagePath('/portal')).toBe(true);
      expect(isPortalPagePath('/portal/dashboard')).toBe(true);
      expect(isPortalPagePath('/en/portal/settings')).toBe(true);

      // 부정 케이스
      expect(isPortalPagePath('/ko/portals')).toBe(false);
      expect(isPortalPagePath('/ko/x/portal')).toBe(false);
      expect(isPortalPagePath('/dashboard')).toBe(false);
      expect(isPortalPagePath('')).toBe(false);
      expect(isPortalPagePath(null)).toBe(false);
      expect(isPortalPagePath(undefined)).toBe(false);
    });
  });

  describe('isPortalApiUrl', () => {
    it('포털 API URL을 올바르게 판정한다 (상대/절대/쿼리 포함)', () => {
      expect(isPortalApiUrl('/api/portal/me?x=1')).toBe(true);
      expect(isPortalApiUrl('https://cobilone.cobil.kr/api/portal/me')).toBe(true);
      expect(isPortalApiUrl('http://localhost:3000/api/portal/orders/123')).toBe(true);
      expect(isPortalApiUrl('/api/portal/auth/login')).toBe(true);

      // 부정 케이스
      expect(isPortalApiUrl('/api/portalx')).toBe(false);
      expect(isPortalApiUrl('/api/auth/session')).toBe(false);
      expect(isPortalApiUrl('/api/companies/list')).toBe(false);
      expect(isPortalApiUrl('')).toBe(false);
      expect(isPortalApiUrl(null)).toBe(false);
      expect(isPortalApiUrl(undefined)).toBe(false);
    });
  });

  describe('portalLoginPath', () => {
    it('언어 접두어를 유지하여 포털 로그인 경로를 반환한다', () => {
      expect(portalLoginPath('/ko/portal/dashboard')).toBe('/ko/portal/login');
      expect(portalLoginPath('/en/portal')).toBe('/en/portal/login');
      expect(portalLoginPath('/ja/dashboard')).toBe('/ja/portal/login');
      expect(portalLoginPath('/portal')).toBe('/ko/portal/login');
      expect(portalLoginPath('')).toBe('/ko/portal/login');
      expect(portalLoginPath(null)).toBe('/ko/portal/login');
      expect(portalLoginPath(undefined)).toBe('/ko/portal/login');
    });
  });

  describe('shouldSignOutInternalSession', () => {
    it('포털 토큰 클레임 존재 시 세션 로그아웃 대상으로 판정한다', () => {
      expect(shouldSignOutInternalSession({ portal: true })).toBe(true);
      expect(shouldSignOutInternalSession({ portal: false })).toBe(true);
      expect(shouldSignOutInternalSession({})).toBe(false);
      expect(shouldSignOutInternalSession(null)).toBe(false);
      expect(shouldSignOutInternalSession(undefined)).toBe(false);
      expect(shouldSignOutInternalSession('not-an-object')).toBe(false);
    });
  });
});
