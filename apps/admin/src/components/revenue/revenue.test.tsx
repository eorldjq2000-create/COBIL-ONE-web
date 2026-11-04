import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatWon, formatPercent, formatYearMonth } from './formatters';
import { RevenueKpiGrid } from './RevenueKpiGrid';
import { ModuleRevenueTable } from './ModuleRevenueTable';
import { MrrTrendChart } from './MrrTrendChart';

describe('ADM-F2b Revenue UI Components & Formatters', () => {
  it('1. formatWon: 쉼표 서식 및 "원" 단위 표기 (₩ 기호 없음)', () => {
    expect(formatWon(1000000)).toBe('1,000,000원');
    expect(formatWon(0)).toBe('0원');
    expect(formatWon(1234.56)).toBe('1,235원');
    expect(formatWon(1000)).not.toContain('₩');
  });

  it('2. formatPercent: 소수점 1자리 퍼센트 포맷', () => {
    expect(formatPercent(12.345)).toBe('12.3%');
    expect(formatPercent(0)).toBe('0.0%');
  });

  it('3. formatYearMonth: YYYYMM -> YYYY.MM', () => {
    expect(formatYearMonth('202611')).toBe('2026.11');
  });

  it('4. RevenueKpiGrid: 6장 KPI 카드 정상 렌더링', () => {
    const mockKpi = {
      mrr: 5000000,
      arr: 60000000,
      net_new_mrr: 250000,
      churn_rate: 1.5,
      trial_conversion_rate: 45.2,
      refund_amount: 100000,
      refund_count: 2,
      net_revenue: 4900000,
      gross_revenue: 5000000,
      active_companies_count: 25,
      current_month: '202611',
    };

    const html = renderToStaticMarkup(<RevenueKpiGrid kpi={mockKpi} loading={false} />);
    expect(html).toContain('월 반복 매출 (MRR)');
    expect(html).toContain('5,000,000원');
    expect(html).toContain('연간 환산 매출 (ARR)');
    expect(html).toContain('60,000,000원');
    expect(html).toContain('+250,000원');
    expect(html).toContain('1.5%');
    expect(html).toContain('45.2%');
    expect(html).toContain('100,000원');
  });

  it('5. ModuleRevenueTable: 모듈별 행 및 합계 렌더링', () => {
    const mockBreakdown = {
      core: { revenue: 100000, mrr: 100000, active_count: 5 },
      finance: { revenue: 50000, mrr: 50000, active_count: 3 },
    };

    const html = renderToStaticMarkup(<ModuleRevenueTable moduleBreakdown={mockBreakdown} loading={false} />);
    expect(html).toContain('모듈별 매출 및 구독 현황');
    expect(html).toContain('합계');
    expect(html).toContain('코어(기본)');
    expect(html).toContain('회계·재무');
  });

  it('6. MrrTrendChart: 12개월 추이 막대 렌더링', () => {
    const mockHistory = [
      {
        month: '202610',
        mrr: 4000000,
        arr: 48000000,
        net_new_mrr: 100000,
        churn_rate: 1.0,
        trial_conversion_rate: 50.0,
        refund_amount: 0,
        refund_count: 0,
        net_revenue: 4000000,
        gross_revenue: 4000000,
        new_mrr: 100000,
        expansion_mrr: 0,
        contraction_mrr: 0,
        churned_mrr: 0,
        active_companies_count: 20,
        churned_companies_count: 0,
        trial_ended_count: 2,
        trial_converted_count: 1,
        module_breakdown: {},
        is_finalized: true,
        finalized_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-01T00:00:00Z',
        computed_at: '2026-11-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(<MrrTrendChart history={mockHistory} loading={false} />);
    expect(html).toContain('12개월 MRR 추이 및 구성');
    expect(html).toContain('2026.10');
  });
});
