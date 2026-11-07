// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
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

  it.each(['invalid', '1.5', '', ' ', null, undefined])('금액 %s는 0원 대신 - 및 오류를 표시한다', async (invalid) => {
    const run = { id: 'cost-invalid', document_no: 'CST-INVALID', status: 'CALCULATED',
      total_actual_cost_krw: invalid, total_standard_cost_krw: '9007199254740993', total_variance_krw: '-3' };
    fetchMock.mockImplementation(async input => {
      const url = String(input);
      if (url.includes('/costing?month=')) return jsonResponse({ rows: [run] });
      if (url.includes('/costing/cost-invalid')) return jsonResponse({ run, components: [{
        id: 'component-invalid', item_id: null, component_type: 'MATERIAL',
        amount_krw: invalid, standard_amount_krw: invalid, variance_amount_krw: invalid,
      }] });
      return jsonResponse({ rows: [] });
    });
    render(<MonthlyActualTab />);
    expect((await screen.findByRole('alert')).textContent).toContain('금액 데이터 오류');
    const row = screen.getByText('MATERIAL').closest('tr')!;
    expect(within(row).getAllByRole('cell').slice(3).map(cell => cell.textContent)).toEqual(['-', '-', '-']);
    expect(screen.queryByText('0 원')).toBeNull();
    expect(screen.getByText('9,007,199,254,740,993 원')).toBeTruthy();
    expect(screen.getByText('-3 원')).toBeTruthy();
  });
});
