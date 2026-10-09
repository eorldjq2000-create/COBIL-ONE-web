import { isPortalClaim } from './portalClaim';

/**
 * 포털 화면 경로 판정 (/ko/portal, /en/portal/..., /portal 등)
 */
export function isPortalPagePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return /^\/[a-z]{2}\/portal(\/|$)/.test(pathname) || /^\/portal(\/|$)/.test(pathname);
}

/**
 * 포털 API URL 판정 (절대 URL 및 상대 경로 지원, 쿼리 무시)
 */
export function isPortalApiUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  let path = url;
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      path = new URL(url).pathname;
    } else {
      path = url.split('?')[0].split('#')[0];
    }
  } catch {
    path = url.split('?')[0].split('#')[0];
  }
  return path.startsWith('/api/portal/');
}

/**
 * 언어 접두어를 유지한 포털 로그인 경로 생성 (기본 ko)
 */
export function portalLoginPath(pathname: string | null | undefined): string {
  if (pathname) {
    const match = pathname.match(/^\/([a-z]{2})(?:\/|$)/);
    if (match) {
      return `/${match[1]}/portal/login`;
    }
  }
  return '/ko/portal/login';
}

/**
 * 포털 토큰 클레임 여부에 따른 내부 세션 로그아웃 필요 판정
 */
export function shouldSignOutInternalSession(claims: unknown): boolean {
  return isPortalClaim(claims);
}
