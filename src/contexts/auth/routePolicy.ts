import { isPortalPagePath } from '@/lib/portal/portalRouteGuard.logic';

export function isPublicPage(pathname: string | null): boolean {
  if (!pathname) return false;
  if (isPortalPagePath(pathname) || pathname === '/auth/callback') return true;
  if (pathname === '/' || /^\/[a-z]{2}\/?$/.test(pathname)) return true;
  return /^\/[a-z]{2}\/(login|register|register-staff|register-personal|signup|terms|privacy|refund|pricing|hero-test|apply|forgot-password|verify-email|auth\/action|mfa-recovery|board\/notice)(\/|$)/.test(pathname);
}
