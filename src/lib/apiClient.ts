import { auth } from '@/lib/firebase';

/**
 * Pure API fetch client with automatic Bearer token injection and 401 interceptor
 */
export async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  let token: string | null = null;
  if (auth?.currentUser) {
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

  if (response.status === 401) {
    console.warn('[ApiClient] Received 401 Unauthorized for URL:', url);
  }

  return response;
}

/**
 * Custom API client hook for automatic Bearer token injection and 401 interceptor
 */
export function useApiClient() {
  return apiFetch;
}
