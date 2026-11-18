// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useVisionFeedback, type VisionFeedback } from '../useVisionFeedback';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

const storageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => { storageMap.set(key, String(value)); },
  removeItem: (key: string) => { storageMap.delete(key); },
  clear: () => { storageMap.clear(); },
};
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true, writable: true });

let currentAppUser: { uid: string; company_code?: string } | null = null;

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: currentAppUser }),
}));

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useVisionFeedback auth headers', () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'f1' }), { status: 201 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (restoreAuth) {
      restoreAuth();
      restoreAuth = null;
    }
    localStorage.clear();
  });

  const data: VisionFeedback = {
    inspect_id: 'i1',
    item_id: 'it1',
    ai_prediction: 'OK',
    human_correction: 'NG',
  };

  it('VF1 세션 있음', async () => {
    restoreAuth = setAuthProviderForTest(fakeAuth('tok-vf').provider);
    currentAppUser = { uid: 'u1', company_code: 'CO_X' };

    const { result } = renderHook(() => useVisionFeedback());
    await act(async () => {
      await result.current.handleSendFeedback(data);
    });

    expect(fetchMock).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v2/r/ai-feedbacks');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-vf');
    expect(headers.get('x-company-id')).toBe('CO_X');
  });

  it('VF2 세션 없음', async () => {
    restoreAuth = setAuthProviderForTest(fakeAuth(null).provider);
    localStorage.setItem('cobil_auth_token', 'tok-ls');
    localStorage.setItem('cobil_company_code', 'CO_LS');
    currentAppUser = { uid: 'u1' };

    const { result } = renderHook(() => useVisionFeedback());
    await act(async () => {
      await result.current.handleSendFeedback(data);
    });

    expect(fetchMock).toHaveBeenCalled();
    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('x-company-id')).toBeNull();
  });
});
