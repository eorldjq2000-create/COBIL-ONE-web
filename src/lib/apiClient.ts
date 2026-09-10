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

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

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
