import { auth } from '@/lib/firebase';

let isMfaRedirecting = false;

export function _resetMfaRedirectingForTest() {
  isMfaRedirecting = false;
}

/**
 * Pure API fetch client with automatic Bearer token injection and 401 interceptor
 */
export async function apiFetch(
  url: string,
  options: RequestInit = {},
  isEmailRetry = false,
  forcedToken?: string
): Promise<Response> {
  let token: string | null = forcedToken || null;
  if (!token && auth?.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch (e) {
      console.warn('[ApiClient] Failed to refresh Firebase token dynamically:', e);
    }
  }

  const isAutoContentTypeBody =
    Boolean(options.body) &&
    ((typeof FormData !== 'undefined' && options.body instanceof FormData) ||
      (typeof Blob !== 'undefined' && options.body instanceof Blob) ||
      (typeof URLSearchParams !== 'undefined' && options.body instanceof URLSearchParams));

  const headers: Record<string, string> = {};
  if (!isAutoContentTypeBody) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.headers) {
    if (typeof Headers !== 'undefined' && options.headers instanceof Headers) {
      options.headers.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(options.headers)) {
      for (const [k, v] of options.headers) {
        headers[k] = v;
      }
    } else {
      Object.assign(headers, options.headers as Record<string, string>);
    }
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 403 && !isEmailRetry && auth?.currentUser) {
    try {
      const cloned = response.clone();
      const data = await cloned.json();
      if (data?.error === 'EMAIL_NOT_VERIFIED') {
        await auth.currentUser.reload();
        const freshToken = await auth.currentUser.getIdToken(true);
        if (auth.currentUser.emailVerified === true) {
          return apiFetch(url, options, true, freshToken);
        }
      } else if (data?.error === 'MFA_ENROLL_REQUIRED') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cobil:mfa-enroll-required'));
        }
      }
    } catch {
      // ignore json parse error or token reload error
    }
  }

  if (response.status === 401) {
    console.warn('[ApiClient] Received 401 Unauthorized for URL:', url);
    try {
      const cloned = response.clone();
      const data = await cloned.json();
      if (data?.error === 'MFA_REQUIRED') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cobil:mfa-required'));

          if (!isMfaRedirecting) {
            isMfaRedirecting = true;
            try {
              Object.keys(localStorage).forEach((key) => {
                if (key.startsWith('mfa_verified_')) {
                  localStorage.removeItem(key);
                }
              });
            } catch {
              // ignore storage access issues
            }

            const path = window.location.pathname || '';
            const segments = path.split('/');
            const first = segments[1]?.toLowerCase();
            const validLangs = ['ko', 'en', 'ja', 'zh'];
            const lang = validLangs.includes(first) ? first : 'ko';
            const loginUrl = `/${lang}/login`;

            if (window.location.pathname !== loginUrl) {
              try {
                if (typeof window.location.assign === 'function') {
                  window.location.assign(loginUrl);
                }
              } catch {
                // ignore
              }
              try {
                window.location.href = loginUrl;
              } catch {
                // ignore
              }
            }
          }
        }
      }
    } catch {
      // JSON 파싱 불가 시 무시
    }
  }

  return response;
}

/**
 * Custom API client hook for automatic Bearer token injection and 401 interceptor
 */
export function useApiClient() {
  return apiFetch;
}
