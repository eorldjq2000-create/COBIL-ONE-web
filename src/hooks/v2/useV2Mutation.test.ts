// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { deferred, fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useV2Mutation } from './useV2Mutation';

describe('v2 mutation hook', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it('posts JSON with the current tenant context and exposes saved data', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'saved' }, 201));
    const { result } = renderHook(() => useV2Mutation<{ id: string }>('items', { companyId: 'company-a' }));
    await act(async () => { await result.current.mutate({ name: 'fake item' }); });
    expect(result.current.data).toEqual({ id: 'saved' });
    expect(result.current.error).toBeNull(); expect(result.current.loading).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/v2/r/items'); expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ name: 'fake item' });
    expect(new Headers(init?.headers).get('x-company-id')).toBe('company-a');
    expect(new Headers(init?.headers).get('idempotency-key')).toBeTruthy();
  });

  it('preserves an error for the UI and rejects to its caller', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'FORBIDDEN', message: 'Denied' } }, 403));
    const { result } = renderHook(() => useV2Mutation('items'));
    await act(async () => {
      await expect(result.current.mutate({})).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    });
    expect(result.current.error).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(result.current.loading).toBe(false);
  });

  it('supports versioned item updates with PATCH', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'row-a', row_version: 2 }));
    const { result } = renderHook(() => useV2Mutation('items'));
    await act(async () => { await result.current.mutate({ row_version: 1, name: 'updated' }, { id: 'row-a', method: 'PATCH' }); });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/r/items/row-a');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('PATCH');
  });

  it('clears the previous company result as soon as tenant context changes', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'company-a-private-result' }, 201));
    const { result, rerender } = renderHook(({ companyId }) => useV2Mutation('items', { companyId }), { initialProps: { companyId: 'company-a' } });
    await act(async () => { await result.current.mutate({}); });
    expect(result.current.data).toEqual({ id: 'company-a-private-result' });
    rerender({ companyId: 'company-b' });
    expect(result.current.data).toBeNull(); expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('aborts an old company write and resets loading on tenant change', async () => {
    const pending = deferred<Response>(); fetchMock.mockReturnValue(pending.promise);
    const { result, rerender } = renderHook(({ companyId }) => useV2Mutation('items', { companyId }), { initialProps: { companyId: 'company-a' } });
    let request!: Promise<unknown>;
    act(() => { request = result.current.mutate({}); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender({ companyId: 'company-b' });
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { pending.resolve(jsonResponse({ id: 'old' })); await request; });
    expect(result.current.data).toBeNull(); expect(result.current.loading).toBe(false);
  });

  it('aborts pending writes on unmount and does not dispatch after a late response', async () => {
    const pending = deferred<Response>(); fetchMock.mockReturnValue(pending.promise);
    const error = vi.spyOn(console, 'error');
    const { result, unmount } = renderHook(() => useV2Mutation('items'));
    let request!: Promise<unknown>;
    act(() => { request = result.current.mutate({}); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    unmount();
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { pending.resolve(jsonResponse({ id: 'late' })); await request; });
    expect(error).not.toHaveBeenCalled();
  });
});
