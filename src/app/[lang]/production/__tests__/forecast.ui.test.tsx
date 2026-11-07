// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import ForecastContainer from '@/components/production/forecast/ForecastContainer';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('ForecastContainer UI test (PGR9-K3)', () => {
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

  it('renders forecast buckets and items using only listColumns, labels confidence, and verifies POSTs', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/r/forecast-buckets')) {
        return jsonResponse({
          rows: [
            {
              id: 'fb-1',
              forecast_id: 'fc-001',
              item_id: 'item-bolt-01',
              bucket_date: '2026-11-01',
              quantity: '450',
              confidence: '92',
              phantom_column: 'PHANTOM_FORECAST_TEXT',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [
            {
              id: 'item-bolt-01',
              sku: 'BOLT-M8',
              name: '정밀 볼트 M8',
              base_uom_id: 'uom-01',
              tracking_type: 'LOT',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/demand-forecasts') && init?.method === 'POST') {
        return jsonResponse({ id: 'df-new', version_no: 'FC-2026-11-test' }, 201);
      }
      if (url.includes('/api/v2/r/mps-plans') && init?.method === 'POST') {
        return jsonResponse({ id: 'mps-new', version_no: 'MPS-2026-11-test' }, 201);
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    render(<ForecastContainer />);

    // 1. 목록 렌더링 검증 (items listColumns: name 사용)
    await waitFor(() => {
      expect(screen.getByText('정밀 볼트 M8')).toBeDefined();
    });

    // 2. 자원에 없는 가짜 필드 비노출 검증 (지어낸 필드 방지 단언)
    expect(screen.queryByText('PHANTOM_FORECAST_TEXT')).toBeNull();

    // 3. confidence 가 신뢰도로 라벨되어 노출되는지 검증 (엔진 응답 정의에 % 단위 없으므로 숫자 그대로 92)
    expect(screen.getByText('신뢰도')).toBeDefined();
    expect(screen.getByText('92')).toBeDefined();

    // 4. 체크박스가 제거되었는지 단언
    expect(screen.queryByRole('checkbox')).toBeNull();

    // 5. 미선택 시 실행 비활성 검증 (Task A & D)
    const runBtn = screen.getByRole('button', { name: /예측 실행/ });
    const mpsBtn = screen.getByRole('button', { name: /MPS 초안 만들기/ });
    expect(runBtn.hasAttribute('disabled')).toBe(true);
    expect(mpsBtn.hasAttribute('disabled')).toBe(true);

    // 6. 알고리즘 선택 후 예측 실행 -> POST /api/v2/r/demand-forecasts 1회 + Idempotency-Key
    const algoSelect = screen.getByLabelText('예측 방법 선택');
    fireEvent.change(algoSelect, { target: { value: 'SES' } });
    expect(runBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(runBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/v2/r/demand-forecasts'));
      expect(postCall).toBeDefined();
      expect(postCall?.[1]?.method).toBe('POST');
      const body = JSON.parse(String(postCall?.[1]?.body));
      expect(body.algorithm_version).toBe('SES');
      const headers = new Headers(postCall?.[1]?.headers);
      expect(headers.get('idempotency-key')).toBeTruthy();
    });

    // 7. 계획 시작/종료일 입력 후 "MPS 초안 만들기" 클릭 -> POST /api/v2/r/mps-plans 1회 + Idempotency-Key
    const startInput = screen.getByLabelText('계획 시작일');
    const endInput = screen.getByLabelText('계획 종료일');
    fireEvent.change(startInput, { target: { value: '2026-11-01' } });
    fireEvent.change(endInput, { target: { value: '2026-11-30' } });
    expect(mpsBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(mpsBtn);

    await waitFor(() => {
      const mpsPostCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/v2/r/mps-plans'));
      expect(mpsPostCall).toBeDefined();
      expect(mpsPostCall?.[1]?.method).toBe('POST');
      const body = JSON.parse(String(mpsPostCall?.[1]?.body));
      expect(body.horizon_start).toBe('2026-11-01');
      expect(body.horizon_end).toBe('2026-11-30');
      const headers = new Headers(mpsPostCall?.[1]?.headers);
      expect(headers.get('idempotency-key')).toBeTruthy();
    });
  });
});
