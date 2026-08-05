import { useAuth } from '@/contexts/AuthContext';

/**
 * Custom API client hook for automatic Bearer token injection and 401 interceptor
 */
export function useApiClient() {
  const { appUser } = useAuth();

  return async (url: string, options: RequestInit = {}): Promise<Response> => {
    let token: string | null = null;
    if (typeof window !== 'undefined') {
      token = sessionStorage.getItem('cobil_auth_token') || localStorage.getItem('cobil_auth_token');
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
  };
}
