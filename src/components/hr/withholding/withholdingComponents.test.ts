import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import WithholdingHeader from './WithholdingHeader';
import UnconfirmedWarning from './UnconfirmedWarning';
import SnapshotDiffWarning from './SnapshotDiffWarning';
import WithholdingTable from './WithholdingTable';
import { formatWon, formatSignedWon } from './formatters';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal' }, children),
}));

describe('Withholding UI Components', () => {
  it('formatters: formatWon 및 formatSignedWon 포맷팅 검증', () => {
    expect(formatWon(48500000)).toBe('48,500,000 원');
    expect(formatWon(0)).toBe('0 원');
    expect(formatSignedWon(3000000)).toBe('+3,000,000 원');
    expect(formatSignedWon(-150000)).toBe('-150,000 원');
  });

  it('WithholdingHeader: 월 선택자 및 상태 버튼 렌더링', () => {
    const htmlUnconfirmed = renderToStaticMarkup(
      React.createElement(WithholdingHeader, {
        yearMonth: '2026-10',
        onMonthChange: vi.fn(),
        isConfirmed: false,
        hasUnconfirmedPayrolls: false,
        onFinalize: vi.fn(),
        onExport: vi.fn(),
        loading: false,
        actionBusy: false,
      })
    );
    expect(htmlUnconfirmed).toContain('미확정');
    expect(htmlUnconfirmed).toContain('신고 자료 확정');

    const htmlConfirmed = renderToStaticMarkup(
      React.createElement(WithholdingHeader, {
        yearMonth: '2026-10',
        onMonthChange: vi.fn(),
        isConfirmed: true,
        hasUnconfirmedPayrolls: false,
        onFinalize: vi.fn(),
        onExport: vi.fn(),
        loading: false,
        actionBusy: false,
      })
    );
    expect(htmlConfirmed).toContain('확정됨');
  });

  it('UnconfirmedWarning: 미확정 급여 경고 배너 렌더링', () => {
    const list = [
      { id: 'p1', employee_name: '김미확', month: '2026-10', status: 'PENDING', gross_amount: 2500000 },
    ];
    const html = renderToStaticMarkup(
      React.createElement(UnconfirmedWarning, { unconfirmedList: list })
    );
    expect(html).toContain('지급 확정되지 않은 급여가 존재합니다.');
    expect(html).toContain('1');
  });

  it('SnapshotDiffWarning: 확정본과 차이 발생 시 경고 배너 렌더링', () => {
    const diff = {
      has_diff: true,
      diff_people: 1,
      diff_total_paid: 3000000,
      diff_income_tax: 100000,
      diff_local_tax: 10000,
      row_diffs: [],
    };
    const html = renderToStaticMarkup(
      React.createElement(SnapshotDiffWarning, { diff })
    );
    expect(html).toContain('확정본과 실시간 급여 데이터 간 차이가 감지되었습니다.');
    expect(html).toContain('+3,000,000 원');
  });

  it('WithholdingTable: 코드별 집계표 렌더링', () => {
    const summary = {
      year_month: '2026-10',
      rows: [
        { code: 'A01', name: '근로소득(간이세액)', category: 'EARNED', people: 12, total_paid: 48500000, income_tax: 1820000, local_tax: 182000 },
        { code: 'A25', name: '사업소득(3.3%)', category: 'BUSINESS', people: 2, total_paid: 6000000, income_tax: 180000, local_tax: 18000 },
      ],
      total: { code: 'TOTAL', name: '합계', category: 'TOTAL', people: 14, total_paid: 54500000, income_tax: 2000000, local_tax: 200000 },
      is_confirmed: false,
    };

    const html = renderToStaticMarkup(
      React.createElement(WithholdingTable, { summary, loading: false, onSelectRow: vi.fn() })
    );
    expect(html).toContain('A01');
    expect(html).toContain('48,500,000 원');
    expect(html).toContain('A25');
    expect(html).toContain('6,000,000 원');
    expect(html).toContain('54,500,000 원');
  });
});
