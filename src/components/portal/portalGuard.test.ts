import { describe, it, expect } from 'vitest';
import { isPortalClaim } from '@/lib/portal/portalClaim';
import {
  isPortalPagePath,
  isPortalApiUrl,
  portalLoginPath,
  shouldSignOutInternalSession,
} from '@/lib/portal/portalRouteGuard.logic';

describe('Portal Route Guard & Cross-Blocking Logic (SPEC §2, §3)', () => {
  it('포털 토큰 클레임 판정: portal 키 존재 시 참, 내부 토큰은 거짓', () => {
    // 포털 토큰
    expect(isPortalClaim({ portal: true, sv: 1 })).toBe(true);
    expect(isPortalClaim({ portal: 'client-1', uid: 'u1' })).toBe(true);

    // 내부 직원 토큰 (portal 필드 없음)
    expect(isPortalClaim({ company_code: 'COMP1', role: 'staff' })).toBe(false);
    expect(isPortalClaim({ uid: 'admin-1', role: 'admin' })).toBe(false);
    expect(isPortalClaim(null)).toBe(false);
    expect(isPortalClaim(undefined)).toBe(false);
  });

  it('포털 토큰으로 내부 화면 접근 시 로그아웃 대상(shouldSignOutInternalSession)으로 판정된다', () => {
    const portalTokenClaims = { portal: true, uid: 'portal-user-1' };
    expect(shouldSignOutInternalSession(portalTokenClaims)).toBe(true);

    const internalTokenClaims = { company_code: 'COMP1', role: 'staff' };
    expect(shouldSignOutInternalSession(internalTokenClaims)).toBe(false);
  });

  it('포털 화면 경로 판정 (isPortalPagePath)', () => {
    expect(isPortalPagePath('/ko/portal')).toBe(true);
    expect(isPortalPagePath('/ko/portal/login')).toBe(true);
    expect(isPortalPagePath('/ko/portal/orders')).toBe(true);
    expect(isPortalPagePath('/ko/portal/orders/ord-123')).toBe(true);
    expect(isPortalPagePath('/ko/portal/shipments')).toBe(true);
    expect(isPortalPagePath('/ko/portal/invoices')).toBe(true);
    expect(isPortalPagePath('/ko/portal/ledger')).toBe(true);
    expect(isPortalPagePath('/ko/portal/account')).toBe(true);
    expect(isPortalPagePath('/en/portal/orders')).toBe(true);

    // 내부 직원 화면은 거짓
    expect(isPortalPagePath('/ko/dashboard')).toBe(false);
    expect(isPortalPagePath('/ko/sales')).toBe(false);
    expect(isPortalPagePath('/ko/warehouse')).toBe(false);
    expect(isPortalPagePath('/ko/finance')).toBe(false);
    expect(isPortalPagePath('/')).toBe(false);
  });

  it('포털 API URL 판정 (isPortalApiUrl)', () => {
    expect(isPortalApiUrl('/api/portal/auth/login')).toBe(true);
    expect(isPortalApiUrl('/api/portal/me')).toBe(true);
    expect(isPortalApiUrl('/api/portal/orders')).toBe(true);
    expect(isPortalApiUrl('/api/portal/shipments')).toBe(true);
    expect(isPortalApiUrl('/api/portal/ledger?from=2026-01-01')).toBe(true);

    // 내부 API는 거짓
    expect(isPortalApiUrl('/api/auth/session')).toBe(false);
    expect(isPortalApiUrl('/api/sales/orders')).toBe(false);
    expect(isPortalApiUrl('/api/finance/ledger')).toBe(false);
  });

  it('언어 접두어를 유지한 포털 로그인 경로 생성 (portalLoginPath)', () => {
    expect(portalLoginPath('/ko/portal/orders')).toBe('/ko/portal/login');
    expect(portalLoginPath('/en/portal/summary')).toBe('/en/portal/login');
    expect(portalLoginPath('/ja/portal')).toBe('/ja/portal/login');
    expect(portalLoginPath('/portal')).toBe('/ko/portal/login');
  });
});
