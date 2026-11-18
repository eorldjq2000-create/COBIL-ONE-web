import { getAccessToken } from './auth';
import { resolveCompanyHeader } from './requestCompany';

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

function withCompany(input: string, headers: HeadersInit | undefined): HeadersInit | undefined {
  if (!headers) {
    const company = resolveCompanyHeader(input, null);
    return company ? { 'x-company-id': company } : undefined;
  }
  if (headers instanceof Headers) {
    const existing = headers.get('x-company-id');
    const company = resolveCompanyHeader(input, existing);
    if (company === existing) return headers;
    const copy = new Headers(headers);
    if (company) copy.set('x-company-id', company);
    else copy.delete('x-company-id');
    return copy;
  }
  if (Array.isArray(headers)) {
    const entry = headers.find(([k]) => k.toLowerCase() === 'x-company-id');
    const existing = entry ? entry[1] : null;
    const company = resolveCompanyHeader(input, existing);
    if (company === existing) return headers;
    const filtered = headers.filter(([k]) => k.toLowerCase() !== 'x-company-id');
    return company ? [...filtered, ['x-company-id', company]] : filtered;
  }
  const rec = headers as Record<string, string>;
  const key = Object.keys(rec).find((k) => k.toLowerCase() === 'x-company-id');
  const existing = key ? rec[key] : null;
  const company = resolveCompanyHeader(input, existing);
  if (company === existing) return headers;
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k.toLowerCase() !== 'x-company-id') next[k] = v;
  }
  if (company) next['x-company-id'] = company;
  return next;
}

/** v2 라우트를 Response 그대로 받는 전역 fetch 대체. Supabase 접근 토큰을 Bearer 로 붙인다. */
export async function v2AuthFetch(input: string, init?: RequestInit): Promise<Response> {
  if (hasAuthorization(init?.headers)) {
    const nextHeaders = withCompany(input, init?.headers);
    return nextHeaders === init?.headers ? fetch(input, init) : fetch(input, { ...init, headers: nextHeaders });
  }
  const token = await getAccessToken().catch(() => null);
  if (!token) return init === undefined ? fetch(input) : fetch(input, init);
  const headers = withCompany(input, withAuthorization(init?.headers, `Bearer ${token}`));
  return fetch(input, { ...init, headers });
}
