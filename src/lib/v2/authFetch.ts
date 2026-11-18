import { getAccessToken } from './auth';

function hasAuthorization(headers: HeadersInit | undefined): boolean {
  if (!headers) return false;
  if (headers instanceof Headers) return headers.has('Authorization');
  if (Array.isArray(headers)) return headers.some(([key]) => key.toLowerCase() === 'authorization');
  return Object.keys(headers).some((key) => key.toLowerCase() === 'authorization');
}

function withAuthorization(headers: HeadersInit | undefined, value: string): HeadersInit {
  if (headers instanceof Headers) {
    const copy = new Headers(headers);
    copy.set('Authorization', value);
    return copy;
  }
  if (Array.isArray(headers)) return [...headers, ['Authorization', value]];
  return { ...(headers ?? {}), Authorization: value };
}

/** v2 라우트를 Response 그대로 받는 전역 fetch 대체. Supabase 접근 토큰을 Bearer 로 붙인다. */
export async function v2AuthFetch(input: string, init?: RequestInit): Promise<Response> {
  if (hasAuthorization(init?.headers)) return fetch(input, init);
  const token = await getAccessToken().catch(() => null);
  if (!token) return init === undefined ? fetch(input) : fetch(input, init);
  return fetch(input, { ...init, headers: withAuthorization(init?.headers, `Bearer ${token}`) });
}
