// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from './auth';
import { v2Fetch, v2Mutate } from './client';
import { fakeAuth, jsonResponse } from './__tests__/fixtures';

describe('v2 client module errors', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let auth: ReturnType<typeof fakeAuth>;
  let restoreAuth: () => void;
  const onDisabled = vi.fn();
  const onReadOnly = vi.fn();

  beforeEach(() => {
    auth = fakeAuth();
    restoreAuth = setAuthProviderForTest(auth.provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
    onDisabled.mockReset();
    onReadOnly.mockReset();
    window.addEventListener('cobil:module-disabled', onDisabled);
    window.addEventListener('cobil:module-read-only', onReadOnly);
  });

  afterEach(() => {
    window.removeEventListener('cobil:module-disabled', onDisabled);
    window.removeEventListener('cobil:module-read-only', onReadOnly);
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('E1 fires cobil:module-disabled with path and method GET on 403 MODULE_DISABLED', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 'MODULE_DISABLED', message: '비활성화된 모듈입니다' } }, 403),
    );
    await expect(v2Fetch('/api/v2/shipments')).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_DISABLED',
    });
    expect(onDisabled).toHaveBeenCalledTimes(1);
    expect((onDisabled.mock.calls[0][0] as CustomEvent).detail).toEqual({
      path: '/api/v2/shipments',
      method: 'GET',
    });
    expect(onReadOnly).toHaveBeenCalledTimes(0);
  });

  it('E2 fires cobil:module-read-only with path and method POST on 403 MODULE_READ_ONLY', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 'MODULE_READ_ONLY', message: '읽기 전용 모듈입니다' } }, 403),
    );
    await expect(
      v2Fetch('/api/v2/shipments', { method: 'POST', body: '{}' }),
    ).rejects.toMatchObject({
      code: 'MODULE_READ_ONLY',
    });
    expect(onReadOnly).toHaveBeenCalledTimes(1);
    expect((onReadOnly.mock.calls[0][0] as CustomEvent).detail.method).toBe('POST');
    expect(onDisabled).toHaveBeenCalledTimes(0);
  });

  it('E3 does not fire custom events for other errors like BRANCH_FORBIDDEN, LINK_DISABLED, MODULE_UNMAPPED', async () => {
    const cases = [
      { status: 403, code: 'BRANCH_FORBIDDEN' },
      { status: 409, code: 'LINK_DISABLED' },
      { status: 403, code: 'MODULE_UNMAPPED' },
    ];
    for (const c of cases) {
      fetchMock.mockResolvedValue(jsonResponse({ error: { code: c.code, message: 'err' } }, c.status));
      await expect(v2Fetch('/api/v2/shipments')).rejects.toMatchObject({ code: c.code });
      expect(onDisabled).toHaveBeenCalledTimes(0);
      expect(onReadOnly).toHaveBeenCalledTimes(0);
    }
  });

  it('E4 fires cobil:module-read-only once and does not retry 403 on v2Mutate', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: 'MODULE_READ_ONLY', message: '읽기 전용 모듈입니다' } }, 403),
    );
    await expect(v2Mutate('/api/v2/shipments', { body: '{}' })).rejects.toMatchObject({
      code: 'MODULE_READ_ONLY',
    });
    expect(onReadOnly).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
