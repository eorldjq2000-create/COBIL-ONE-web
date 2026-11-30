// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, renderHook, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from './fixtures';
import CrpContainer from '@/components/production/crp/CrpContainer';
import { useRankPermissionMatrix } from '@/components/staff/hooks/useRankPermissionMatrix';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    // Fresh function reference every time useLanguage() is called
    t: (k: string) => k,
    lang: 'KO',
    language: 'ko',
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01', branch: 'b1', rank: '대표' },
    currentViewBranchId: null,
  }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

describe('PGR38-ID7 Idempotency & Dependency Stability', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('(a, b, c) CrpContainer uses fixed idempotency key on retry after failure, generates new key after success, and key is non-empty', async () => {
    const crpRunKeys: string[] = [];
    let crpRunCallCount = 0;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/api/v2/r/crp-loads') && method === 'GET') {
        return jsonResponse({
          rows: [
            {
              id: 'load-1', crp_run_id: 'crp-1', work_center_id: 'WC-01',
              bucket_date: '2026-11-10', capacity_minutes: '480', load_minutes: '240',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/mrp-runs') && method === 'GET') {
        return jsonResponse({
          rows: [{ id: 'mrp-run-1' }],
        });
      }
      if (url.includes('/api/v2/engines/crp/run') && method === 'POST') {
        crpRunCallCount++;
        const key = headers.get('Idempotency-Key') || '';
        crpRunKeys.push(key);
        if (crpRunCallCount === 1) {
          // First attempt fails with 500
          return jsonResponse({ error: 'FAILED_ONCE' }, 500);
        }
        // Subsequent attempts succeed
        return jsonResponse({ success: true, crp_run_id: 'crp-run-1' }, 200);
      }
      return jsonResponse({ error: 'UNKNOWN' }, 404);
    });

    render(<CrpContainer />);

    await waitFor(() => {
      expect(screen.getByText('WC-01')).toBeDefined();
    });

    const calcButton = screen.getByRole('button', { name: /계산/ });

    // Call 1: fails
    fireEvent.click(calcButton);
    await waitFor(() => {
      expect(crpRunCallCount).toBe(1);
    });

    // (c) key is non-empty
    expect(crpRunKeys[0]).toBeTruthy();

    // Call 2: retry after failure -> should reuse same idempotency key
    fireEvent.click(calcButton);
    await waitFor(() => {
      expect(crpRunCallCount).toBe(2);
    });

    // (a) first call failed, retry has the SAME Idempotency-Key
    expect(crpRunKeys[1]).toBe(crpRunKeys[0]);

    // Call 3: repeat after success -> should generate a DIFFERENT idempotency key
    fireEvent.click(calcButton);
    await waitFor(() => {
      expect(crpRunCallCount).toBe(3);
    });

    // (b) after success, next request has a DIFFERENT Idempotency-Key
    expect(crpRunKeys[2]).not.toBe(crpRunKeys[1]);
  });

  it('(d) useRankPermissionMatrix does not trigger additional fetch on rerender with same props', async () => {
    let fetchCount = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/settings/rank-permissions')) {
        fetchCount++;
        return jsonResponse({ matrix: {}, migrated: true }, 200);
      }
      return jsonResponse({ error: 'UNKNOWN' }, 404);
    });

    const { result, rerender } = renderHook(() => useRankPermissionMatrix());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(fetchCount).toBe(1);

    // Rerender hook (with dynamic t from useLanguage)
    rerender();

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    // (d) Fetch count should remain 1
    expect(fetchCount).toBe(1);
  });
});
