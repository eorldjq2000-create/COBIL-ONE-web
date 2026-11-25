import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getAuditLogs } from './audit';

vi.mock('@sentry/nextjs', () => ({ captureRequestError: vi.fn() }));
vi.mock('../../../sentry.server.config', () => ({}));

const ENV_KEYS = ['COBIL_LOCAL_MODE', 'NEXT_PUBLIC_COBIL_LOCAL_MODE', 'NEXT_RUNTIME', 'LICENSE_SERVER_URL'] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const savedFetch = globalThis.fetch;
const original = vi.fn(async () => new Response('ok'));

describe('localEgressGuard — 클라우드 모드', () => {
  it('로컬 모드가 아니면 register() 가 fetch 를 바꾸지 않는다', async () => {
    delete process.env.COBIL_LOCAL_MODE;
    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    process.env.NEXT_RUNTIME = 'nodejs';
    globalThis.fetch = original as unknown as typeof fetch;
    const { register } = await import('@/instrumentation');
    await register();
    expect(globalThis.fetch).toBe(original);
  });
});

describe('localEgressGuard — 허용 판정', () => {
  it('isLocalEgressAllowed 는 라이선스 호스트·루프백·data/blob 만 허용한다', async () => {
    const { isLocalEgressAllowed } = await import('./localEgressGuard');
    const env = { LICENSE_SERVER_URL: 'https://license.example.test/' };
    expect(isLocalEgressAllowed('https://license.example.test/x', env)).toBe(true);
    expect(isLocalEgressAllowed('http://127.0.0.1:18080/health', env)).toBe(true);
    expect(isLocalEgressAllowed('http://[::1]:3000/', env)).toBe(true);
    expect(isLocalEgressAllowed('http://LOCALHOST:3000/', env)).toBe(true);
    expect(isLocalEgressAllowed('data:text/plain,hi', env)).toBe(true);
    expect(isLocalEgressAllowed('https://license.example.test.evil.invalid/', env)).toBe(false);
    expect(isLocalEgressAllowed('https://evil.invalid/?u=https://license.example.test', env)).toBe(false);
    expect(isLocalEgressAllowed('http://127.0.0.2/', env)).toBe(false);
    expect(isLocalEgressAllowed('/relative', env)).toBe(false);
    expect(isLocalEgressAllowed('https://license.example.test/', {})).toBe(false);
    expect(isLocalEgressAllowed('https://license.example.test/', { LICENSE_SERVER_URL: 'not a url' })).toBe(false);
  });
});

describe('localEgressGuard — 로컬 모드', () => {
  beforeAll(async () => {
    process.env.COBIL_LOCAL_MODE = 'true';
    process.env.NEXT_RUNTIME = 'nodejs';
    process.env.LICENSE_SERVER_URL = 'https://license.example.test';
    globalThis.fetch = original as unknown as typeof fetch;
    const { register } = await import('@/instrumentation');
    await register();
  });

  afterAll(() => {
    globalThis.fetch = savedFetch;
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('외부 호스트 fetch 는 LOCAL_EGRESS_BLOCKED 로 거부되고 원본은 호출되지 않는다', async () => {
    original.mockClear();
    await expect(globalThis.fetch('https://api.example.invalid/v1/x')).rejects.toThrow(/LOCAL_EGRESS_BLOCKED: api\.example\.invalid/);
    expect(original).not.toHaveBeenCalled();
    expect(getAuditLogs().some((l) => l.host === 'api.example.invalid' && l.byteLength === 0)).toBe(true);
  });

  it('라이선스 서버·루프백 호스트는 원본 fetch 로 통과한다', async () => {
    original.mockClear();
    await globalThis.fetch('https://license.example.test/api/v1/login');
    await globalThis.fetch('http://127.0.0.1:18080/health');
    await globalThis.fetch(new URL('http://localhost:3000/api/v2/ping'));
    expect(original).toHaveBeenCalledTimes(3);
  });

  it('node:http·https request/get 과 http2 connect 도 외부 호스트를 거부한다', () => {
    expect(() => http.request('http://api.example.invalid/x')).toThrow(/LOCAL_EGRESS_BLOCKED/);
    expect(() => http.get({ hostname: 'api.example.invalid', path: '/' })).toThrow(/LOCAL_EGRESS_BLOCKED/);
    expect(() => https.request({ host: 's3.example.invalid', path: '/' })).toThrow(/LOCAL_EGRESS_BLOCKED/);
    expect(() => https.get('https://models.example.invalid/x')).toThrow(/LOCAL_EGRESS_BLOCKED/);
    expect(() => http2.connect('https://grpc.example.invalid')).toThrow(/LOCAL_EGRESS_BLOCKED/);
  });

  it('URL 과 options 를 함께 넘겨도 실제 접속 호스트로 판정한다', () => {
    expect(() => http.request('http://evil.invalid/x', { host: '127.0.0.1' })).toThrow(/LOCAL_EGRESS_BLOCKED: evil\.invalid/);
    expect(() => http.request('http://127.0.0.1/x', { hostname: 'evil.invalid' })).toThrow(/LOCAL_EGRESS_BLOCKED: evil\.invalid/);
    const req = http.request('http://evil.invalid/x', { hostname: '127.0.0.1', port: 9 });
    req.on('error', () => {});
    req.destroy();
    expect(req).toBeInstanceOf(http.ClientRequest);
  });

  it('http.ClientRequest 직접 생성도 외부 호스트를 거부한다', () => {
    expect(() => new http.ClientRequest('http://evil.invalid/x')).toThrow(/LOCAL_EGRESS_BLOCKED: evil\.invalid/);
  });

  it('허용 호스트가 외부로 리다이렉트하면 따라가지 않고 거부한다', async () => {
    original.mockClear();
    original.mockImplementationOnce(async () => new Response(null, { status: 307, headers: { location: 'https://evil.invalid/steal' } }));
    await expect(globalThis.fetch('https://license.example.test/api/v1/login', { method: 'POST', body: 'x' })).rejects.toThrow(/LOCAL_EGRESS_BLOCKED: evil\.invalid/);
    const calls = original.mock.calls as unknown as Array<[string, RequestInit | undefined]>;
    expect(calls).toHaveLength(1);
    expect(calls[0][1]?.redirect).toBe('manual');
  });

  it('허용 호스트 사이 리다이렉트는 따라가고 303 은 GET 으로 바꾼다', async () => {
    original.mockClear();
    original.mockImplementationOnce(async () => new Response(null, { status: 303, headers: { location: '/api/v1/done' } }));
    const res = await globalThis.fetch('https://license.example.test/api/v1/login', { method: 'POST', body: 'x' });
    expect(res.status).toBe(200);
    const calls = original.mock.calls as unknown as Array<[string, RequestInit | undefined]>;
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).toBe('https://license.example.test/api/v1/done');
    expect(calls[1][1]?.method).toBe('GET');
    expect(calls[1][1]?.redirect).toBe('manual');
  });

  it('node:http 루프백 요청은 거부하지 않는다', () => {
    const req = http.request({ hostname: '127.0.0.1', port: 9, path: '/' });
    req.on('error', () => {});
    req.destroy();
    expect(req).toBeInstanceOf(http.ClientRequest);
  });
});
