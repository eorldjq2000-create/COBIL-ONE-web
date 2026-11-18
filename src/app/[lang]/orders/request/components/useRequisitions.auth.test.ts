import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import {
  fetchRequisitionsApi,
  submitRequisitionApi,
  cancelRequisitionApi,
} from './useRequisitions';

describe('useRequisitions auth', () => {
  let restore: (() => void) | null = null;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    restore?.();
    restore = null;
    vi.unstubAllGlobals();
  });

  it('R1: fetchRequisitionsApi attaches Bearer token and company-id', async () => {
    restore = setAuthProviderForTest(fakeAuth('tok-req').provider);
    await fetchRequisitionsApi('c1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/v2/r/purchase-requisitions');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-req');
    expect(headers.get('x-company-id')).toBe('c1');
  });

  it('R2: submitRequisitionApi attaches Bearer token, method, and body', async () => {
    restore = setAuthProviderForTest(fakeAuth('tok-req').provider);
    await submitRequisitionApi('id-1', 3, 'c1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/v2/purchasing/requisitions/id-1/submit');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-req');
    expect(headers.get('x-company-id')).toBe('c1');
    expect(init?.body).toBe(JSON.stringify({ row_version: 3 }));
  });

  it('R3: cancelRequisitionApi attaches Bearer token', async () => {
    restore = setAuthProviderForTest(fakeAuth('tok-req').provider);
    await cancelRequisitionApi('id-1', '사유', 'c1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/v2/r/purchase-requisitions/id-1/cancel');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-req');
    expect(headers.get('x-company-id')).toBe('c1');
    expect(init?.body).toBe(JSON.stringify({ reason: '사유' }));
  });

  it('R4: fetchRequisitionsApi without session has no Authorization and keeps x-company-id', async () => {
    restore = setAuthProviderForTest({
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    } as any);
    await fetchRequisitionsApi('c1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/v2/r/purchase-requisitions');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('x-company-id')).toBe('c1');
  });
});
