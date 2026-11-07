// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { StandardCostTab } from '@/components/costing/StandardCostTab';
import { MonthlyActualTab } from '@/components/costing/MonthlyActualTab';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('Production Costing UI', () => {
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

  it('StandardCostTab: items 자원의 listColumns 로 제품 목록을 렌더링하고 지어낸 필드는 노출하지 않는다', async () => {
    // items listColumns: ['sku', 'name', 'base_uom_id', 'tracking_type']
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        rows: [
          {
            id: 'item-uuid-1',
            sku: 'GEAR-001',
            name: '정밀 기어 부품',
            base_uom_id: '00000000-0000-0000-0000-000000000001',
            tracking_type: 'LOT',
            invented_field_cost: 'SHOULD_NOT_BE_RENDERED',
          },
        ],
        limit: 50,
        offset: 0,
      })
    );

    await act(async () => {
      render(<StandardCostTab />);
    });

    await waitFor(() => {
      expect(screen.getByText('정밀 기어 부품')).toBeTruthy();
      expect(screen.getByText('GEAR-001')).toBeTruthy();
    });

    // 지어낸 필드가 화면에 나타나지 않음을 검증
    expect(screen.queryByText('SHOULD_NOT_BE_RENDERED')).toBeNull();
  });

  it('MonthlyActualTab: 원가 계산 버튼 클릭 시 POST /api/v2/engines/costing/run 과 Idempotency-Key 가 전송된다', async () => {
    // 최초 조회: 빈 목록
    fetchMock.mockResolvedValueOnce(jsonResponse({ rows: [] }));

    await act(async () => {
      render(<MonthlyActualTab />);
    });

    // 실행 엔드포인트 mock
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          run: {
            id: 'cost-run-1',
            document_no: 'CST-202610-001',
            month: '2026-10',
            status: 'CALCULATED',
          },
          summary: {
            actual: '1000000',
            standard: '950000',
            variance: '50000',
            finished: '900000',
            wip: '100000',
          },
        },
        201
      )
    );
    // 재조회 mock (items 및 run 조회)
    fetchMock.mockResolvedValueOnce(jsonResponse({ rows: [] }));

    const calcButton = screen.getByRole('button', { name: '계산' });
    await act(async () => {
      fireEvent.click(calcButton);
    });

    await waitFor(() => {
      const runCall = fetchMock.mock.calls.find(([path]) => String(path).includes('/api/v2/engines/costing/run'));
      expect(runCall).toBeTruthy();
      if (runCall) {
        const [path, init] = runCall;
        expect(path).toBe('/api/v2/engines/costing/run');
        expect(init?.method).toBe('POST');
        const headers = new Headers(init?.headers);
        expect(headers.get('idempotency-key')).toBeTruthy();
        expect(headers.get('content-type')).toBe('application/json');
      }
    });
  });

  it('MonthlyActualTab: 엔진 응답의 _krw 를 BigInt 로 정밀도 손실 없이 계산 및 표시한다', async () => {
    // MAX_SAFE_INTEGER(9007199254740991)를 초과하는 대규모 원가 금액
    const hugeActual = '9007199254740993';
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/engines/costing?month=')) {
        return jsonResponse({
          rows: [
            {
              id: 'cost-run-big',
              document_no: 'CST-202610-BIG',
              period_start: '2026-10-01',
              period_end: '2026-10-31',
              status: 'CALCULATED',
              total_actual_cost_krw: hugeActual,
              total_standard_cost_krw: '9007199254740990',
              total_variance_krw: '3',
              finished_cost_krw: hugeActual,
              wip_cost_krw: '0',
            },
          ],
        });
      }
      if (url.includes('/api/v2/engines/costing/cost-run-big')) {
        return jsonResponse({
          run: {
            id: 'cost-run-big',
            document_no: 'CST-202610-BIG',
            period_start: '2026-10-01',
            period_end: '2026-10-31',
            status: 'CALCULATED',
            total_actual_cost_krw: hugeActual,
            total_standard_cost_krw: '9007199254740990',
            total_variance_krw: '3',
            finished_cost_krw: hugeActual,
            wip_cost_krw: '0',
          },
          components: [
            {
              id: 'comp-big-1',
              production_order_id: 'order-1',
              item_id: null,
              component_type: 'MATERIAL',
              amount_krw: hugeActual,
              standard_amount_krw: '9007199254740990',
              variance_amount_krw: '3',
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    await act(async () => {
      render(<MonthlyActualTab />);
    });

    await waitFor(() => {
      expect(screen.getByText('CST-202610-BIG')).toBeTruthy();
      // Number 변환 시 9,007,199,254,740,992로 손실되지만 BigInt 변환 시 끝자리 3 보존
      expect(screen.getAllByText('9,007,199,254,740,993 원').length).toBeGreaterThanOrEqual(1);
    });
  });
});
