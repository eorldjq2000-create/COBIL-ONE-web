import { describe, it, expect } from 'vitest';
import { calculateWithholdingDiff } from './diff';
import { WithholdingSummary } from './types';

describe('withholding diff', () => {
  const baseSummary: WithholdingSummary = {
    year_month: '2026-10',
    rows: [
      { code: 'A01', name: '근로(간이)', category: 'EARNED', people: 10, total_paid: 30000000, income_tax: 1000000, local_tax: 100000 },
      { code: 'A20', name: '퇴직소득', category: 'RETIREMENT', people: 1, total_paid: 10000000, income_tax: 300000, local_tax: 30000 },
    ],
    total: { code: 'TOTAL', name: '합계', category: 'TOTAL', people: 11, total_paid: 40000000, income_tax: 1300000, local_tax: 130000 },
    is_confirmed: true,
  };

  it('동일한 스냅샷과 실시간 데이터 간에는 차이가 0(has_diff: false)', () => {
    const diff = calculateWithholdingDiff(baseSummary, baseSummary);
    expect(diff.has_diff).toBe(false);
    expect(diff.diff_total_paid).toBe(0);
    expect(diff.diff_people).toBe(0);
    expect(diff.row_diffs.length).toBe(0);
  });

  it('급여가 변경되거나 추가되었을 때 차이 금액과 인원 변동을 정확히 포착(has_diff: true)', () => {
    const modifiedSummary: WithholdingSummary = {
      ...baseSummary,
      rows: [
        { code: 'A01', name: '근로(간이)', category: 'EARNED', people: 11, total_paid: 33000000, income_tax: 1100000, local_tax: 110000 },
        { code: 'A20', name: '퇴직소득', category: 'RETIREMENT', people: 1, total_paid: 10000000, income_tax: 300000, local_tax: 30000 },
      ],
      total: { code: 'TOTAL', name: '합계', category: 'TOTAL', people: 12, total_paid: 43000000, income_tax: 1400000, local_tax: 140000 },
    };

    const diff = calculateWithholdingDiff(modifiedSummary, baseSummary);
    expect(diff.has_diff).toBe(true);
    expect(diff.diff_people).toBe(1);
    expect(diff.diff_total_paid).toBe(3000000);
    expect(diff.diff_income_tax).toBe(100000);
    expect(diff.diff_local_tax).toBe(10000);
    expect(diff.row_diffs.length).toBe(1);
    expect(diff.row_diffs[0].code).toBe('A01');
    expect(diff.row_diffs[0].diff_total_paid).toBe(3000000);
  });
});
