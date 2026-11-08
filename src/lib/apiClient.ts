import { getAccessToken } from '@/lib/v2/auth';
import { notifyLegacyResponse } from '@/lib/v2/legacyMigration';

export function _resetMfaRedirectingForTest() {
  // 이전 클라이언트의 리다이렉트 잠금은 사용하지 않는다.
}

/** Supabase 세션만 사용하며 v1의 401을 재시도하거나 로그아웃하지 않는다. */
export async function apiFetch(
  url: string, options: RequestInit = {}, _legacyEmailRetry = false, _legacyToken?: string
): Promise<Response> {
  const base = typeof window === 'undefined' ? 'https://app.example.test' : window.location.origin;
  const parsed = new URL(url, base);
  if (parsed.origin !== base || !parsed.pathname.startsWith('/api/') || url.includes('\\')) {
    throw new Error('INVALID_API_PATH');
  }
  const token = await getAccessToken();
  const automaticBody = Boolean(options.body) &&
    ((typeof FormData !== 'undefined' && options.body instanceof FormData) ||
     (typeof Blob !== 'undefined' && options.body instanceof Blob) ||
     (typeof URLSearchParams !== 'undefined' && options.body instanceof URLSearchParams));
  const headers = new Headers(options.headers);
  if (!automaticBody && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.delete('Authorization');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  notifyLegacyResponse(url, response);
  if (response.status === 403 && parsed.pathname.startsWith('/api/v2/')) {
    const body = await response.clone().json().catch(() => null);
    if (body?.error?.code === 'MFA_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cobil:mfa-required'));
    }
  }
  return response;
}
export function useApiClient() { return apiFetch; }
