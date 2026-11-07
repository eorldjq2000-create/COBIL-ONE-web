// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeCompanyChanges } from '@/lib/v2/realtime';
import { useV2Realtime } from './useV2Realtime';

vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn() }));

describe('v2 realtime hook', () => {
  let receive: Parameters<typeof subscribeCompanyChanges>[1];
  const unsubscribe = vi.fn();
  const signal = { resource_type: 'employment_contract', resource_id: 'row-a', event_version: 1 };
  beforeEach(() => {
    vi.useFakeTimers(); unsubscribe.mockReset();
    vi.mocked(subscribeCompanyChanges).mockReset().mockImplementation((_companyId, onChange) => {
      receive = onChange; return unsubscribe;
    });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('coalesces three relevant signals within 250ms into one refetch', () => {
    const refetch = vi.fn();
    renderHook(() => useV2Realtime('company-a', ['employment_contract'], refetch));
    act(() => {
      receive(signal); vi.advanceTimersByTime(75);
      receive({ ...signal, resource_id: 'row-b' }); vi.advanceTimersByTime(75);
      receive({ ...signal, event_version: 2 }); vi.advanceTimersByTime(249);
    });
    expect(refetch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('ignores unrelated resources and uses the latest refetch without resubscribing', () => {
    const first = vi.fn(), latest = vi.fn();
    const { rerender } = renderHook(({ refetch }) => useV2Realtime('company-a', ['employment_contract'], refetch), { initialProps: { refetch: first } });
    act(() => { receive({ ...signal, resource_type: 'employee' }); vi.advanceTimersByTime(300); });
    expect(first).not.toHaveBeenCalled();
    rerender({ refetch: latest });
    act(() => { receive(signal); vi.advanceTimersByTime(250); });
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(subscribeCompanyChanges).toHaveBeenCalledTimes(1);
  });

  it('cancels the timer and subscription on unmount and ignores late signals', () => {
    const refetch = vi.fn();
    const { unmount } = renderHook(() => useV2Realtime('company-a', ['employment_contract'], refetch));
    act(() => receive(signal)); unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    act(() => { receive(signal); vi.advanceTimersByTime(500); });
    expect(refetch).not.toHaveBeenCalled();
  });

  it('does not subscribe without a company and cleans up on company change', () => {
    const { rerender } = renderHook(({ companyId }) => useV2Realtime(companyId, ['employee'], vi.fn()), { initialProps: { companyId: null as string | null } });
    expect(subscribeCompanyChanges).not.toHaveBeenCalled();
    rerender({ companyId: 'company-a' }); rerender({ companyId: 'company-b' });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(vi.mocked(subscribeCompanyChanges).mock.calls.map(([id]) => id)).toEqual(['company-a', 'company-b']);
  });
});
