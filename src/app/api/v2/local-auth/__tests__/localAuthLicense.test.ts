import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.fn();
vi.mock('@/server/db/pool', () => ({ getPool: () => ({ query: queryMock }) }));

import { POST } from '@/app/api/v2/local-auth/route';
import { hashLocalPassword, signLocalAccessToken } from '@/server/auth/localAuthToken';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'owner@example.test';
const PASSWORD = 'pw-license-123';
const ENV_KEYS = ['COBIL_LOCAL_MODE', 'LOCAL_SESSION_SECRET', 'LICENSE_SERVER_URL'] as const;
const saved: Record<string, string | undefined> = {};

function post(body: unknown, bearer?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  return new Request('http://localhost/api/v2/local-auth', { method: 'POST', headers, body: JSON.stringify(body) });
}

function workerLogin(ticket: string) {
  return vi.fn(async (_url: string, _init?: RequestInit) => Response.json({
    ok: true, data: { ticket, sessionVersion: 2, expiresAt: 1, licenseExpiresAt: 2, daysRemaining: 30, plan: 'LICENSE_3Y' },
  }));
}

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.COBIL_LOCAL_MODE = 'true';
  process.env.LOCAL_SESSION_SECRET = 'f'.repeat(64);
  process.env.LICENSE_SERVER_URL = 'https://license.example.test';
  queryMock.mockReset();
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals();
});

describe('C-LIC2 local-auth license ticket', () => {
  it('local-auth logout clears the license ticket cookie', async () => {
    const res = await POST(post({ action: 'logout' }));
    expect(res.status).toBe(200);
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith('cobil_license_ticket='));
    expect(cleared).toBeDefined();
    expect(cleared).toContain('Max-Age=0');
  });

  it('local-auth login issues an HttpOnly SameSite=Strict license ticket cookie from the worker login', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: USER_ID, email: EMAIL, password_hash: hashLocalPassword(PASSWORD) }] });
    const fetchMock = workerLogin('ticket-abc');
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(post({ action: 'login', email: EMAIL, password: PASSWORD }));
    expect(res.status).toBe(200);
    const ticket = res.headers.getSetCookie().find((c) => c.startsWith('cobil_license_ticket='));
    expect(ticket).toBeDefined();
    expect(ticket).toContain('cobil_license_ticket=ticket-abc');
    expect(ticket).toContain('HttpOnly');
    expect(ticket).toContain('SameSite=Strict');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://license.example.test/api/v1/auth/login');
    const sent = JSON.parse(String(init?.body));
    expect(sent.userId).toBe(USER_ID);
    expect(sent.deviceFingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('local-auth login still succeeds without a ticket when the license server is down', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: USER_ID, email: EMAIL, password_hash: hashLocalPassword(PASSWORD) }] });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const res = await POST(post({ action: 'login', email: EMAIL, password: PASSWORD }));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_license_ticket='))).toBe(false);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_auth_token='))).toBe(true);
  });

  it('license_login sends consents with the bearer user and answers licensed true', async () => {
    const signed = await signLocalAccessToken({ id: USER_ID, email: EMAIL });
    const fetchMock = workerLogin('ticket-xyz');
    vi.stubGlobal('fetch', fetchMock);
    const consents = [{ type: 'TERMS', version: '2026-10-04' }, { type: 'PRIVACY', version: '2026-10-04' }];
    const res = await POST(post({ action: 'license_login', consents }, signed.token));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, licensed: true });
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_license_ticket=ticket-xyz'))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sent.userId).toBe(USER_ID);
    expect(sent.consents).toEqual(consents);
  });

  it('license_login rejects malformed consents and a missing bearer token', async () => {
    const signed = await signLocalAccessToken({ id: USER_ID, email: EMAIL });
    const bad = await POST(post({ action: 'license_login', consents: [{ type: 'terms', version: '1' }] }, signed.token));
    expect(bad.status).toBe(400);
    const anon = await POST(post({ action: 'license_login' }));
    expect(anon.status).toBe(401);
  });
});
