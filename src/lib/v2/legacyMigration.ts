import { isPortalApiUrl } from '@/lib/portal/portalRouteGuard.logic';

export function notifyLegacyResponse(input: RequestInfo | URL, response: Response): void {
  if (typeof window === 'undefined' || (response.status !== 401 && response.status !== 410)) return;
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/api/v2/') || isPortalApiUrl(url.pathname)) return;
  window.dispatchEvent(new CustomEvent('cobil:legacy-api-unavailable'));
}
