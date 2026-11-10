// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { useApprovalPolicy } from '../useApprovalPolicy';

const mockFirestore = vi.hoisted(() => ({
  doc: vi.fn(),
  onSnapshot: vi.fn(),
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: mockFirestore.doc,
  onSnapshot: mockFirestore.onSnapshot,
}));

const mockCompanyId = '11111111-1111-4111-8111-111111111111';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { company_code: 'COMP_A', role: 'admin' },
    activeCompanyId: mockCompanyId,
    me: { company_id: mockCompanyId },
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useApprovalPolicy v2 hook', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('loads approval_policy from v2 settings when available and verifies 0 firestore calls', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (
        path === '/api/v2/operations/settings' &&
        method === 'GET' &&
        headers.get('x-company-id') === mockCompanyId
      ) {
        return jsonResponse({
          settings: [
            {
              setting_key: 'approval_policy',
              value: { ...DEFAULT_APPROVAL_POLICY, thresholdAmount: 5000000 },
            },
          ],
        });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND' } }, 404);
    });

    const { result } = renderHook(() => useApprovalPolicy());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.policy.thresholdAmount).toBe(5000000);
    expect(mockFirestore.doc).not.toHaveBeenCalled();
    expect(mockFirestore.onSnapshot).not.toHaveBeenCalled();
  });

  it('falls back to DEFAULT_APPROVAL_POLICY when setting is absent in v2 response', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (
        path === '/api/v2/operations/settings' &&
        method === 'GET' &&
        headers.get('x-company-id') === mockCompanyId
      ) {
        return jsonResponse({ settings: [] });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND' } }, 404);
    });

    const { result } = renderHook(() => useApprovalPolicy());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.policy).toEqual(DEFAULT_APPROVAL_POLICY);
    expect(mockFirestore.doc).not.toHaveBeenCalled();
    expect(mockFirestore.onSnapshot).not.toHaveBeenCalled();
  });

  it('calls POST /api/v2/operations/settings 1 time with setting_key and value on updatePolicy without firestore calls', async () => {
    const postCalls: Array<{ url: string; init?: RequestInit }> = [];

    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (
        path === '/api/v2/operations/settings' &&
        headers.get('x-company-id') === mockCompanyId
      ) {
        if (method === 'GET') {
          return jsonResponse({ settings: [] });
        }
        if (method === 'POST') {
          postCalls.push({ url: path, init });
          return jsonResponse({
            setting: {
              setting_key: 'approval_policy',
              value: { ...DEFAULT_APPROVAL_POLICY, thresholdAmount: 3000000 },
            },
          });
        }
      }
      return jsonResponse({ error: { code: 'NOT_FOUND' } }, 404);
    });

    const { result } = renderHook(() => useApprovalPolicy());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let success = false;
    await act(async () => {
      success = await result.current.updatePolicy({ thresholdAmount: 3000000 });
    });

    expect(success).toBe(true);
    expect(postCalls).toHaveLength(1);
    const postBody = JSON.parse(String(postCalls[0].init?.body));
    expect(postBody.setting_key).toBe('approval_policy');
    expect(postBody.value).toMatchObject({ thresholdAmount: 3000000 });
    expect(postBody.value.updated_at).toBeUndefined();
    expect(postBody.value.updated_by).toBeUndefined();
    expect(mockFirestore.doc).not.toHaveBeenCalled();
    expect(mockFirestore.onSnapshot).not.toHaveBeenCalled();
  });
});
