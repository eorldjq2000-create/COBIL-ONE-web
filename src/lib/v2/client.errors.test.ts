// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from './auth';
import { V2Error, v2Fetch } from './client';
import { fakeAuth, jsonResponse } from './__tests__/fixtures';

describe('v2 client errors', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let auth: ReturnType<typeof fakeAuth>;
  let restoreAuth: () => void;
  beforeEach(() => {
    auth = fakeAuth(); restoreAuth = setAuthProviderForTest(auth.provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => { restoreAuth(); vi.unstubAllGlobals(); });

  it('preserves the 403 error code and message', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'BRANCH_FORBIDDEN', message: 'Branch access denied' } }, 403));
    await expect(v2Fetch('/api/v2/r/items')).rejects.toMatchObject({
      name: 'V2Error', status: 403, code: 'BRANCH_FORBIDDEN', message: 'Branch access denied',
    });
    expect(auth.methods.signOut).not.toHaveBeenCalled();
  });

  it.each(['<html>upstream failure</html>', 'null', '{"error":null}'])('preserves status 500 for body %s', async (body) => {
    fetchMock.mockResolvedValue(new Response(body, { status: 500 }));
    await expect(v2Fetch('/api/v2/r/items')).rejects.toMatchObject({ status: 500, code: 'HTTP_500' });
  });

  it('signs out exactly once before navigating to the current language login on 401', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }, 401));
    window.history.replaceState(null, '', '/en/hr/contracts');
    const navigate = vi.fn(() => { expect(auth.methods.signOut).toHaveBeenCalledTimes(1); });
    await expect(v2Fetch('/api/v2/r/items', { navigate })).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/en/login');
    expect(auth.methods.signOut).toHaveBeenCalledTimes(1);
  });

  it('keeps the original 401 and navigates even if sign-out fails', async () => {
    auth.methods.signOut.mockRejectedValueOnce(new Error('sign-out unavailable'));
    fetchMock.mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    const navigate = vi.fn();
    await expect(v2Fetch('/api/v2/r/items', { lang: 'ko', navigate })).rejects.toBeInstanceOf(V2Error);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/ko/login');
    expect(auth.methods.signOut).toHaveBeenCalledTimes(1);
  });

  it('returns undefined for an empty 204 response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(v2Fetch('/api/v2/r/items')).resolves.toBeUndefined();
  });
});
