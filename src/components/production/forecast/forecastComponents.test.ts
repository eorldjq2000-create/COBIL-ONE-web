import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ForecastTable from './ForecastTable';
import ForecastEvidenceChart from './ForecastEvidenceChart';
import { ItemForecastResult } from '@/lib/forecast/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => React.createElement('div', null, children),
  LineChart: ({ children }: any) => React.createElement('div', { 'data-testid': 'line-chart' }, children),
  Line: () => React.createElement('div', null),
  XAxis: () => React.createElement('div', null),
  YAxis: () => React.createElement('div', null),
  CartesianGrid: () => React.createElement('div', null),
  Tooltip: () => React.createElement('div', null),
  Legend: () => React.createElement('div', null),
}));

describe('FCST-2: Forecast UI Components', () => {
  const sampleItems: ItemForecastResult[] = [
    {
      itemId: 'BRACKET-A',
      itemName: '브래킷A',
      selectedMethod: 'WMA',
      methodName: '가중이동평균(WMA3)',
      mape: 8.2,
      historyMonths: 6,
      history: [
        { month: '2026-08', qty: 500 },
        { month: '2026-09', qty: 520 },
        { month: '2026-10', qty: 540 },
      ],
      forecast: [
        { month: '2026-11', qty: 520 },
        { month: '2026-12', qty: 540 },
        { month: '2027-01', qty: 530 },
      ],
      status: 'OK',
    },
    {
      itemId: 'NEW-B',
      itemName: '신제품B',
      selectedMethod: 'INSUFFICIENT_DATA',
      methodName: '데이터 부족',
      mape: null,
      historyMonths: 2,
      history: [
        { month: '2026-09', qty: 10 },
        { month: '2026-10', qty: 20 },
      ],
      forecast: [],
      status: 'INSUFFICIENT_DATA',
      reason: '3개월 이상 수주 이력 필요',
    },
  ];

  it('ForecastTable: 품목 목록과 예측치, MAPE, 데이터 부족 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(ForecastTable, {
        items: sampleItems,
        selectedItem: null,
        onSelectItem: vi.fn(),
        checkedIds: new Set(['BRACKET-A']),
        onToggleCheck: vi.fn(),
        onToggleCheckAll: vi.fn(),
      })
    );

    expect(html).toContain('브래킷A');
    expect(html).toContain('신제품B');
    expect(html).toContain('8.2%');
    expect(html).toContain('520');
    expect(html).toContain('540');
    expect(html).toContain('530');
    expect(html).toContain('데이터 부족');
  });

  it('ForecastEvidenceChart: 과거 실적 대비 예측치 근거 및 차트 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(ForecastEvidenceChart, { item: sampleItems[0] })
    );

    expect(html).toContain('브래킷A');
    expect(html).toContain('MAPE: 8.2%');
    expect(html).toContain('가중이동평균(WMA3)');
    expect(html).toContain('data-testid="line-chart"');
  });

  it('ForecastEvidenceChart: 선택 품목이 없을 때 안내 문구 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(ForecastEvidenceChart, { item: null })
    );
    expect(html).toContain('품목을 선택하면 과거 실적과 예측 근거 차트가 표시됩니다.');
  });
});
