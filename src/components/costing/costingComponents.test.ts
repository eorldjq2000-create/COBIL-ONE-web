import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CostingHeader } from './CostingHeader';
import { VarianceDetailModal } from './VarianceDetailModal';
import { formatKrw, formatVarianceKrw } from './costFormatters';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal' }, children),
}));

describe('Costing UI Components', () => {
  it('costFormatters: 숫자를 원화 및 차이 포맷으로 변환한다', () => {
    expect(formatKrw(5000)).toBe('5,000 원');
    expect(formatVarianceKrw(2500)).toBe('+2,500 원');
    expect(formatVarianceKrw(-1500)).toBe('-1,500 원');
    expect(formatKrw(null)).toBe('0 원');
  });

  it('CostingHeader: 탭 버튼들을 정상 렌더링한다', () => {
    const handleTabChange = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(CostingHeader, { activeTab: 'standard', onTabChange: handleTabChange })
    );

    expect(html).toContain('원가 관리');
    expect(html).toContain('설정');
    expect(html).toContain('표준원가');
    expect(html).toContain('월 실적');
  });

  it('VarianceDetailModal: 4대 원가 차이 분석 내용을 렌더링한다', () => {
    const mockOrder = {
      order_id: 'PO-101',
      product_name: '브래킷A',
      quantity: 500,
      standard_material_cost: 2525000,
      standard_labor_cost: 625000,
      standard_overhead_cost: 300000,
      standard_total_cost: 3450000,
      actual_material_cost: 2610000,
      actual_labor_cost: 625000,
      actual_overhead_cost: 300000,
      actual_total_cost: 3535000,
      total_variance: 85000,
      material_price_variance: 85000,
      material_qty_variance: 0,
      labor_rate_variance: 0,
      labor_eff_variance: 0,
      overhead_variance: 0,
      primary_cause: '재료 가격' as const,
    };

    const html = renderToStaticMarkup(
      React.createElement(VarianceDetailModal, { isOpen: true, onClose: vi.fn(), order: mockOrder })
    );

    expect(html).toContain('원가 차이 세부 분석');
    expect(html).toContain('재료 가격 차이');
    expect(html).toContain('재료 가격');
    expect(html).toContain('+85,000 원');
  });
});
