// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { MonthlyActualTab } from '@/components/costing/MonthlyActualTab';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('MonthlyActualTab error handling', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('MonthlyActualTab: 원가 계산 조회 실패 시 에러를 삼키지 않고 costing-fetch-error 에 표시한다', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/items')) {
        return new Response(JSON.stringify({ rows: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error('원가 엔진 통신 오류');
    });

    await act(async () => {
      render(<MonthlyActualTab />);
    });

    await waitFor(() => {
      const errEl = screen.getByTestId('costing-fetch-error');
      expect(errEl).toBeTruthy();
      expect(errEl.textContent).toContain('원가 엔진 통신 오류');
    });
  });
});
