import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from './auth';
import { setRequestCompany } from './requestCompany';
import { v2AuthFetch } from './authFetch';

describe('v2AuthFetch', () => {
  let restore: (() => void) | null = null;
  let mockFetch: ReturnType<typeof vi.fn>;
  let mockResponse: Response;

  beforeEach(() => {
    mockResponse = new Response('{}', { status: 200 });
    mockFetch = vi.fn(async () => mockResponse);
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    setRequestCompany(null);
    restore?.();
    restore = null;
    vi.unstubAllGlobals();
  });

  function setupSession(session: { access_token: string } | null, error: Error | null = null) {
    const getSession = vi.fn(async () => ({
      data: { session: session as any },
      error,
    }));
    restore = setAuthProviderForTest({
      getSession,
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    } as any);
    return { getSession };
  }

  it('A1: adds Bearer token to headers and returns the Response object when session exists', async () => {
    setupSession({ access_token: 'tok' });
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]).toEqual([
      '/api/v2/x',
      { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' }, body: '{}' },
    ]);
    expect(res).toBe(mockResponse);
  });

  it('A2: passes init as-is when session is null', async () => {
    setupSession(null);
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]).toBe(init);
    expect(res).toBe(mockResponse);
  });

  it('A3: calls fetch with only input when session is null and init is undefined', async () => {
    setupSession(null);
    const res = await v2AuthFetch('/api/v2/x');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0].length).toBe(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/v2/x');
    expect(res).toBe(mockResponse);
  });

  it('A4: attaches Authorization header in new init when session exists and init is undefined', async () => {
    setupSession({ access_token: 'tok' });
    const res = await v2AuthFetch('/api/v2/x');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]).toEqual([
      '/api/v2/x',
      { headers: { Authorization: 'Bearer tok' } },
    ]);
    expect(res).toBe(mockResponse);
  });

  it('A5: passes through without calling getSession if headers already have authorization', async () => {
    const { getSession } = setupSession({ access_token: 'tok' });
    const init = { headers: { authorization: 'Bearer mine' } };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]).toBe(init);
    expect(getSession).toHaveBeenCalledTimes(0);
    expect(res).toBe(mockResponse);
  });

  it('A6: copies Headers instance, attaches Authorization, and keeps original intact', async () => {
    setupSession({ access_token: 'tok' });
    const originalHeaders = new Headers({ 'Content-Type': 'application/json' });
    const init = { headers: originalHeaders };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const passedHeaders = mockFetch.mock.calls[0][1].headers;
    expect(passedHeaders).toBeInstanceOf(Headers);
    expect(passedHeaders.get('Authorization')).toBe('Bearer tok');
    expect(passedHeaders.get('Content-Type')).toBe('application/json');
    expect(originalHeaders.has('Authorization')).toBe(false);
    expect(res).toBe(mockResponse);
  });

  it('A7: appends Authorization pair when headers is an array', async () => {
    setupSession({ access_token: 'tok' });
    const originalHeaders: [string, string][] = [['Content-Type', 'application/json']];
    const init = { headers: originalHeaders };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1].headers).toEqual([
      ['Content-Type', 'application/json'],
      ['Authorization', 'Bearer tok'],
    ]);
    expect(res).toBe(mockResponse);
  });

  it('A8: does not throw when getSession fails, passes init as-is', async () => {
    setupSession(null, new Error('boom'));
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]).toBe(init);
    expect(res).toBe(mockResponse);
  });

  it('A9: adds x-company-id U to headers maintaining plain object', async () => {
    setupSession({ access_token: 'tok' });
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });
    const init = { method: 'POST', headers: { 'x-company-id': 'CO_A' } };
    const res = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const passedHeaders = mockFetch.mock.calls[0][1].headers;
    expect(passedHeaders).not.toBeInstanceOf(Headers);
    expect(Array.isArray(passedHeaders)).toBe(false);
    expect(passedHeaders['x-company-id']).toBe(U);
    expect(passedHeaders.Authorization).toBe('Bearer tok');
    expect(res).toBe(mockResponse);
  });

  it('A10: attaches Authorization and x-company-id U when session exists and init is undefined', async () => {
    setupSession({ access_token: 'tok' });
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });
    const res = await v2AuthFetch('/api/v2/x');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]).toEqual([
      '/api/v2/x',
      { headers: { Authorization: 'Bearer tok', 'x-company-id': U } },
    ]);
    expect(res).toBe(mockResponse);
  });

  it('A11: passes arguments as-is without attaching company header when session is null', async () => {
    setupSession(null);
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });
    const res1 = await v2AuthFetch('/api/v2/x');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0].length).toBe(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/v2/x');
    expect(res1).toBe(mockResponse);

    mockFetch.mockClear();
    const init = { method: 'POST', headers: { 'x-company-id': 'CO_A' } };
    const res2 = await v2AuthFetch('/api/v2/x', init);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]).toBe(init);
    expect(res2).toBe(mockResponse);
  });
});
