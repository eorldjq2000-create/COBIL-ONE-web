// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { deferred, fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useV2List } from './useV2List';
import { useV2Item } from './useV2Item';

describe('v2 read hooks', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it('loads and refetches a list through the actual v2 client', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ rows: [{ id: 'first' }], limit: 10, offset: 0 }))
      .mockResolvedValueOnce(jsonResponse({ rows: [{ id: 'second' }], limit: 10, offset: 0 }));
    const { result, rerender } = renderHook(() => useV2List<{ id: string }>('items', { limit: 10 }, { companyId: 'company-a' }));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual([{ id: 'first' }]));
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
    rerender();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.refetch(); });
    expect(result.current.data).toEqual([{ id: 'second' }]);
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('x-company-id')).toBe('company-a');
  });

  it('loads one item and exposes a typed HTTP error on failure', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'row-a' }))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404));
    const { result } = renderHook(() => useV2Item<{ id: string }>('items', 'row-a'));
    await waitFor(() => expect(result.current.data?.id).toBe('row-a'));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/r/items/row-a');
    await act(async () => { await result.current.refetch(); });
    expect(result.current.error).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(result.current.loading).toBe(false);
  });

  it.each(['list', 'item'] as const)('aborts %s on unmount and ignores a late response without warnings', async (kind) => {
    const pending = deferred<Response>(); fetchMock.mockReturnValue(pending.promise);
    const warn = vi.spyOn(console, 'warn'); const error = vi.spyOn(console, 'error');
    const rendered = vi.fn();
    const useReadHook = kind === 'list' ? () => useV2List('items') : () => useV2Item('items', 'row-a');
    const { result, unmount } = renderHook(() => { const value = useReadHook(); rendered(); return value; });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const signal = fetchMock.mock.calls[0][1]?.signal;
    const refetch = result.current.refetch;
    unmount();
    expect(signal?.aborted).toBe(true);
    const count = rendered.mock.calls.length;
    await act(async () => { pending.resolve(jsonResponse(kind === 'list' ? { rows: [{ id: 'late' }] } : { id: 'late' })); });
    await act(async () => { await refetch(); });
    expect(rendered).toHaveBeenCalledTimes(count);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });

  it('ignores an older response after the resource changes even if transport ignores abort', async () => {
    const old = deferred<Response>();
    fetchMock.mockReturnValueOnce(old.promise).mockResolvedValueOnce(jsonResponse({ id: 'new' }));
    const { result, rerender } = renderHook(({ id }) => useV2Item<{ id: string }>('items', id), { initialProps: { id: 'old' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const previousSignal = fetchMock.mock.calls[0][1]?.signal;
    rerender({ id: 'new' });
    await waitFor(() => expect(result.current.data?.id).toBe('new'));
    expect(previousSignal?.aborted).toBe(true);
    await act(async () => { old.resolve(jsonResponse({ id: 'old' })); });
    expect(result.current.data?.id).toBe('new');
  });
});
