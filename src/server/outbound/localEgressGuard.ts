/**
 * 로컬 설치판 송신 차단 — 허용: 루프백 + LICENSE_SERVER_URL 호스트 (+ data:/blob:).
 * fetch·node:http·node:https·node:http2 를 한 곳에서 감싼다(SDK 생성부는 그대로 둔다).
 * ponytail: net·tls 직접 소켓, undici 패키지 직접 import, http2 connect 의 createConnection 으로 넘긴 사용자 소켓, 설치 전에 떼어 간 함수 참조(const { request } = http)는 못 막는다. 쓰기 시작하면 여기에 감싸기를 더한다.
 */
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import { syncBuiltinESMExports } from 'node:module';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { recordOutboundAudit } from './audit';

type Env = Record<string, string | undefined>;
type AnyFn = (...args: unknown[]) => unknown;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const g = globalThis as unknown as { __cobilLocalEgressGuard?: boolean };

export function isLocalEgressHostAllowed(host: string, env: Env = process.env): boolean {
  const h = host.trim().toLowerCase();
  if (LOOPBACK_HOSTS.has(h)) return true;
  const license = env.LICENSE_SERVER_URL?.trim();
  if (!license) return false;
  try {
    return new URL(license).hostname.toLowerCase() === h;
  } catch {
    return false;
  }
}

export function isLocalEgressAllowed(rawUrl: string, env: Env = process.env): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
  return isLocalEgressHostAllowed(url.hostname, env);
}

function blockEgress(host: string, path: string, method: string): never {
  recordOutboundAudit({ host, path, method, byteLength: 0, maskedCount: 0 });
  throw new Error(`LOCAL_EGRESS_BLOCKED: ${host}`);
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

const MAX_REDIRECTS = 20;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function assertEgressAllowed(rawUrl: string, method: string, env: Env): void {
  if (isLocalEgressAllowed(rawUrl, env)) return;
  let host = 'invalid-url';
  try {
    host = new URL(rawUrl).hostname;
  } catch {
    // 잘못된 주소도 거부한다
  }
  blockEgress(host, '/', method);
}

export function createGuardedFetch(original: typeof fetch, env: Env = process.env): typeof fetch {
  const guarded = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let url = urlOf(input);
    let method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    assertEgressAllowed(url, method, env);
    const mode = init?.redirect ?? (input instanceof Request ? input.redirect : 'follow');
    if (mode !== 'follow') return original(input, init);
    // 리다이렉트는 가드가 한 단계씩 따라간다 — 대상 주소마다 같은 허용 판정을 거친다.
    let res = await original(input, { ...init, redirect: 'manual' });
    let nextInit: RequestInit = { ...init, method, redirect: 'manual' };
    if (input instanceof Request && !init?.headers) nextInit.headers = input.headers;
    for (let hop = 0; REDIRECT_STATUSES.has(res.status); hop++) {
      const location = res.headers.get('location');
      if (!location) return res;
      if (hop >= MAX_REDIRECTS) throw new Error('LOCAL_EGRESS_REDIRECT_LIMIT');
      url = new URL(location, url).href;
      const toGet = (res.status === 303 && method !== 'HEAD') || ((res.status === 301 || res.status === 302) && method === 'POST');
      if (toGet) {
        method = 'GET';
        nextInit = { ...nextInit, method, body: undefined };
      }
      assertEgressAllowed(url, method, env);
      res = await original(url, nextInit);
    }
    return res;
  };
  return Object.assign(guarded, original) as typeof fetch;
}

function hostOfRequestArgs(args: unknown[]): string {
  const [first, second] = args;
  const urlArg = typeof first === 'string' ? first : first instanceof URL ? first.href : null;
  let merged: { hostname?: unknown; host?: unknown } = {};
  if (urlArg !== null) {
    try {
      merged = { hostname: new URL(urlArg).hostname };
    } catch {
      return 'invalid-url';
    }
  }
  const opts = urlArg === null ? first : second;
  if (opts && typeof opts === 'object') merged = { ...merged, ...(opts as object) };
  if (typeof merged.hostname === 'string' && merged.hostname) return merged.hostname;
  if (typeof merged.host === 'string' && merged.host) return merged.host;
  return 'localhost';
}

function guardRequest(fn: AnyFn, label: string): AnyFn {
  return function guardedRequest(this: unknown, ...args: unknown[]) {
    const host = hostOfRequestArgs(args);
    if (!isLocalEgressHostAllowed(host)) blockEgress(host, '/', label);
    return fn.apply(this, args);
  };
}

function guardConnect(fn: AnyFn): AnyFn {
  return function guardedConnect(this: unknown, ...args: unknown[]) {
    const [authority] = args;
    let host = 'invalid-url';
    try {
      host = new URL(authority instanceof URL ? authority.href : String(authority)).hostname;
    } catch {
      // 잘못된 주소도 거부한다
    }
    if (!isLocalEgressHostAllowed(host)) blockEgress(host, '/', 'HTTP2_CONNECT');
    return fn.apply(this, args);
  };
}

export function installLocalEgressGuard(): boolean {
  if (!isLocalInstallMode() || g.__cobilLocalEgressGuard) return false;
  g.__cobilLocalEgressGuard = true;
  globalThis.fetch = createGuardedFetch(globalThis.fetch);
  const httpMod = http as unknown as Record<'request' | 'get', AnyFn>;
  const httpsMod = https as unknown as Record<'request' | 'get', AnyFn>;
  const http2Mod = http2 as unknown as Record<'connect', AnyFn>;
  httpMod.request = guardRequest(httpMod.request, 'HTTP_REQUEST');
  httpMod.get = guardRequest(httpMod.get, 'HTTP_GET');
  httpsMod.request = guardRequest(httpsMod.request, 'HTTPS_REQUEST');
  httpsMod.get = guardRequest(httpsMod.get, 'HTTPS_GET');
  http2Mod.connect = guardConnect(http2Mod.connect);
  (http as unknown as { ClientRequest: typeof http.ClientRequest }).ClientRequest = new Proxy(http.ClientRequest, {
    construct(target, ctorArgs, newTarget) {
      const host = hostOfRequestArgs(ctorArgs);
      if (!isLocalEgressHostAllowed(host)) blockEgress(host, '/', 'HTTP_CLIENT_REQUEST');
      return Reflect.construct(target, ctorArgs, newTarget) as object;
    },
  });
  syncBuiltinESMExports();
  return true;
}
