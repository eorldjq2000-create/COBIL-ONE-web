import { getAccessToken } from '@/lib/v2/auth';
import { notifyLegacyResponse } from '@/lib/v2/legacyMigration';
import { resolveCompanyHeader } from '@/lib/v2/requestCompany';

export function _resetMfaRedirectingForTest() {
  // 이전 클라이언트의 리다이렉트 잠금은 사용하지 않는다.
}

/** Supabase 세션만 사용하며 v1의 401을 재시도하거나 로그아웃하지 않는다. */
export async function apiFetch(
  url: string, options: RequestInit = {}, _legacyEmailRetry = false, _legacyToken?: string
): Promise<Response> {
  const base = typeof window === 'undefined' ? 'https://app.example.test' : (window.location.origin || 'https://app.example.test');
  const parsed = new URL(url, base);
  if (parsed.origin !== base || !parsed.pathname.startsWith('/api/') || url.includes('\\')) {
    throw new Error('INVALID_API_PATH');
  }
  const token = _legacyToken ?? (await getAccessToken());
  const automaticBody = Boolean(options.body) &&
    ((typeof FormData !== 'undefined' && options.body instanceof FormData) ||
     (typeof Blob !== 'undefined' && options.body instanceof Blob) ||
     (typeof URLSearchParams !== 'undefined' && options.body instanceof URLSearchParams));
  const headers: Record<string, string> = {};
  if (!automaticBody) headers['Content-Type'] = 'application/json';
  if (options.headers) {
    if (typeof Headers !== 'undefined' && options.headers instanceof Headers) {
      options.headers.forEach((value, key) => { headers[key] = value; });
    } else if (Array.isArray(options.headers)) {
      for (const [k, v] of options.headers) { headers[k] = v; }
    } else {
      Object.assign(headers, options.headers as Record<string, string>);
    }
  }
  let existingCompany: string | null = null;
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === 'x-company-id') {
      existingCompany = headers[k];
      delete headers[k];
    }
  }
  const company = resolveCompanyHeader(parsed.pathname, existingCompany);
  if (company) headers['x-company-id'] = company;
  const method = (options.method ?? 'GET').toUpperCase();
  if (parsed.pathname.startsWith('/api/v2/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const existingIdemKey = Object.keys(headers).find((k) => k.toLowerCase() === 'idempotency-key');
    if (!existingIdemKey || !headers[existingIdemKey]?.trim()) {
      if (existingIdemKey) delete headers[existingIdemKey];
      headers['Idempotency-Key'] = crypto.randomUUID();
    }
  }
  delete headers['Authorization'];
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  notifyLegacyResponse(url, response);
  if (response.status === 403) {
    const body = await response.clone().json().catch(() => null);
    const code = body?.error?.code ?? body?.error;
    if (code === 'MFA_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cobil:mfa-required'));
    } else if (code === 'MFA_ENROLL_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cobil:mfa-enroll-required'));
    }
  }
  return response;
}
export function useApiClient() { return apiFetch; }
