import { assertCurrentSession, expireAccessSession, getAccessSession, refreshAccessSession } from './auth';
import type { AccessSession } from './sessionCookie';
import { responseError, V2Error } from './errors';
import { resolveCompanyHeader } from './requestCompany';

export { V2Error } from './errors';

export interface V2Context {
  companyId?: string;
  branchId?: string | null;
  lang?: string;
  navigate?: (path: string) => void;
}
export type V2RequestInit = RequestInit & V2Context;
export interface V2ListParams {
  limit?: number;
  offset?: number;
  filters?: Record<string, string | number | boolean | null | undefined>;
}
export interface V2ListResult<T> { rows: T[]; limit: number; offset: number }

const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
let scopeVersion = 0;

export function invalidateV2Scope(): void { scopeVersion++; }

function writeHeaders(init: V2RequestInit, method: string): Headers {
  const headers = new Headers(init.headers);
  if (writeMethods.has(method)) {
    if (!headers.get('Idempotency-Key')?.trim()) headers.set('Idempotency-Key', crypto.randomUUID());
    if (typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  return headers;
}

async function expireSession(init: V2Context, session: AccessSession): Promise<void> {
  const routeLang = typeof window === 'undefined' ? '' : window.location.pathname.split('/')[1];
  const candidate = init.lang ?? routeLang;
  const lang = /^[a-z]{2}(?:-[a-zA-Z]{2})?$/.test(candidate) ? candidate : 'ko';
  await expireAccessSession(session, () => {
    try {
      const navigate = init.navigate ?? ((path: string) => window.location.assign(path));
      navigate(`/${lang}/login`);
    } catch { /* 원래 HTTP 오류를 보존한다. */ }
  });
}

export async function v2Fetch<T = unknown>(path: string, init: V2RequestInit = {}): Promise<T> {
  // Bearer 토큰이 다른 출처나 API 경로로 전달되지 않게 호출 경계를 고정한다.
  const url = new URL(path, 'https://v2.example.test');
  if (!path.startsWith('/api/v2/') || !url.pathname.startsWith('/api/v2/') || path.includes('\\')) {
    throw new V2Error(400, 'INVALID_PATH');
  }
  init.signal?.throwIfAborted();
  const version = scopeVersion;
  const session = await getAccessSession();
  init.signal?.throwIfAborted();
  if (!session) throw new V2Error('UNAUTHENTICATED');
  const current = async () => {
    if (version !== scopeVersion) throw new V2Error(409, 'SCOPE_CHANGED');
    await assertCurrentSession(session);
  };
  const { companyId, branchId, lang: _lang, navigate: _navigate, ...request } = init;
  const method = (request.method ?? 'GET').toUpperCase();
  const headers = writeHeaders(init, method);
  headers.set('Authorization', `Bearer ${session.token}`);
  const company = resolveCompanyHeader(path, companyId ?? headers.get('x-company-id')); if (company) headers.set('x-company-id', company);
  if (branchId !== undefined) {
    if (branchId === null) headers.delete('x-branch-id');
    else headers.set('x-branch-id', branchId);
  }
  let firstBody = request.body;
  let retryBody = request.body;
  if (request.body instanceof ReadableStream) [firstBody, retryBody] = request.body.tee();
  await current();
  init.signal?.throwIfAborted();
  let response = await fetch(path, { ...request, body: firstBody, method, headers });
  await current();
  if (response.status === 401) {
    const original = await responseError(response);
    await current();
    if (original.code === 'V1_AUTH_REMOVED' || original.code === 'MFA_REQUIRED') {
      if (original.code === 'MFA_REQUIRED' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cobil:mfa-required'));
      }
      throw original;
    }
    let renewed: AccessSession;
    try { renewed = await refreshAccessSession(session); }
    catch (error) {
      if (error instanceof V2Error && error.code === 'SESSION_CHANGED') throw error;
      await expireSession(init, session);
      throw original;
    }
    await current();
    init.signal?.throwIfAborted();
    headers.set('Authorization', `Bearer ${renewed.token}`);
    response = await fetch(path, { ...request, body: retryBody, method, headers });
    await current();
  }
  if (!response.ok) {
    const error = await responseError(response);
    if (error.status === 403 && error.code === 'MFA_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cobil:mfa-required'));
    }
    if (error.status === 403 && (error.code === 'MODULE_DISABLED' || error.code === 'MODULE_READ_ONLY') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(error.code === 'MODULE_DISABLED' ? 'cobil:module-disabled' : 'cobil:module-read-only', { detail: { path: url.pathname, method } }));
    }
    if (response.status === 401) await expireSession(init, session);
    throw error;
  }
  if (response.status === 204 || method === 'HEAD') return undefined as T;
  const data = await response.json() as T;
  await current();
  return data;
}

export function resourcePath(resource: string, id?: string): string {
  if (!/^[a-z][a-z0-9-]{1,60}$/.test(resource)) throw new V2Error(400, 'INVALID_RESOURCE');
  return `/api/v2/r/${resource}${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;
}

export async function v2List<T = unknown>(resource: string, params: V2ListParams = {}, init: V2RequestInit = {}): Promise<V2ListResult<T>> {
  const limit = Math.max(1, Math.min(200, Math.trunc(Number.isNaN(params.limit) ? 50 : params.limit ?? 50)));
  const offset = Number.isSafeInteger(params.offset) && params.offset! >= 0 ? params.offset! : 0;
  const search = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  for (const [key, value] of Object.entries(params.filters ?? {})) {
    if (key === 'limit' || key === 'offset') throw new V2Error(400, 'INVALID_FILTER');
    if (value !== null && value !== undefined) search.set(key, String(value));
  }
  return v2Fetch<V2ListResult<T>>(`${resourcePath(resource)}?${search}`, { ...init, method: 'GET' });
}

export async function v2Mutate<T = unknown>(path: string, init: V2RequestInit = {}, options: { retries?: number } = {}): Promise<T> {
  const method = (init.method ?? 'POST').toUpperCase();
  if (!writeMethods.has(method)) throw new V2Error(400, 'INVALID_MUTATION_METHOD');
  const headers = writeHeaders(init, method);
  const retryLimit = Number.isFinite(options.retries) ? Math.max(0, Math.min(3, Math.trunc(options.retries!))) : 1;
  for (let attempt = 0; ; attempt++) {
    try { return await v2Fetch<T>(path, { ...init, method, headers }); }
    catch (error) {
      const retryable = error instanceof V2Error ? [408, 429, 500, 502, 503, 504].includes(error.status) : error instanceof TypeError;
      if (init.signal?.aborted || !retryable || attempt >= retryLimit) throw error;
    }
  }
}
