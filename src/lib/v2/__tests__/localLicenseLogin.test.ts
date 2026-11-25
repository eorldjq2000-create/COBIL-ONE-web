// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';

describe('C-LIC2 local license login after onboarding', () => {
  beforeEach(() => { sessionStorage.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

  it('posts license_login with the stored bearer token and consents', async () => {
    sessionStorage.setItem('cobil:local_session', JSON.stringify({
      access_token: 'local-token', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 600,
    }));
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, licensed: true }));
    vi.stubGlobal('fetch', fetchMock);
    const consents = [{ type: 'TERMS', version: '2026-10-04' }];
    await expect(requestLocalLicenseLogin(consents)).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v2/local-auth');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer local-token');
    expect(JSON.parse(String(init?.body))).toEqual({ action: 'license_login', consents });
  });

  it('returns false without a session or when the server is unreachable, and never throws', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestLocalLicenseLogin([])).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    sessionStorage.setItem('cobil:local_session', JSON.stringify({ access_token: 'local-token', user: { id: 'u1' } }));
    await expect(requestLocalLicenseLogin([])).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
