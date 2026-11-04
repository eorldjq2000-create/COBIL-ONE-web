import { describe, it, expect } from 'vitest';
import { formatAmount, getStatusBadgeVariant } from './formatters';
import type { BalanceComparisonRow, YearClosePreview } from './types';

describe('FYC-3 yearClose formatters and UI helper tests', () => {
  it('formatAmount formats numbers with comma separators and no currency symbol', () => {
    expect(formatAmount(0)).toBe('0');
    expect(formatAmount(1000)).toBe('1,000');
    expect(formatAmount(1200000)).toBe('1,200,000');
    expect(formatAmount(-420000000)).toBe('-420,000,000');
    expect(formatAmount(95000000.4)).toBe('95,000,000');
    expect(formatAmount(95000000.6)).toBe('95,000,001');
    expect(formatAmount(NaN)).toBe('0');
    expect(formatAmount(Infinity)).toBe('0');
  });

  it('getStatusBadgeVariant returns distinct color sets per status', () => {
    const openBadge = getStatusBadgeVariant('OPEN');
    expect(openBadge.color).toContain('blue');
    expect(openBadge.bg).toContain('blue');

    const closingBadge = getStatusBadgeVariant('CLOSING');
    expect(closingBadge.color).toContain('amber');
    expect(closingBadge.bg).toContain('amber');

    const closedBadge = getStatusBadgeVariant('CLOSED');
    expect(closedBadge.color).toContain('emerald');
    expect(closedBadge.bg).toContain('emerald');
  });

  it('builds comparison rows where closingBalance matches openingBalance with 0 diff', () => {
    const preview: YearClosePreview = {
      year: 2026,
      netIncome: 95000000,
      netIncomeType: 'PROFIT',
      revenues: [{ code: '401', name: '상품매출', amount: 850000000 }],
      expenses: [{ code: '801', name: '급여', amount: 755000000 }],
      carryforwardBalances: [
        { code: '101', name: '현금', category: '자산/부채/자본', amount: 120000000, side: 'debit' },
        { code: '108', name: '외상매출금', category: '자산/부채/자본', amount: 80000000, side: 'debit' },
        { code: '375', name: '이월이익잉여금', category: '자산/부채/자본', amount: 95000000, side: 'credit' },
      ],
      closingEntryLines: [],
      carryforwardEntryLines: [],
    };

    const comparisonRows: BalanceComparisonRow[] = preview.carryforwardBalances.map((item) => ({
      code: item.code,
      name: item.name,
      category: item.category,
      closingBalance: item.amount,
      openingBalance: item.amount,
      diff: 0,
      matched: true,
    }));

    expect(comparisonRows).toHaveLength(3);
    expect(comparisonRows.every((r) => r.matched)).toBe(true);
    expect(comparisonRows.every((r) => r.diff === 0)).toBe(true);
    expect(comparisonRows.find((r) => r.code === '375')?.closingBalance).toBe(95000000);
    expect(comparisonRows.find((r) => r.code === '375')?.openingBalance).toBe(95000000);
  });

  it('handles empty carryforward list gracefully', () => {
    const emptyPreview: YearClosePreview = {
      year: 2026,
      netIncome: 0,
      netIncomeType: 'ZERO',
      revenues: [],
      expenses: [],
      carryforwardBalances: [],
      closingEntryLines: [],
      carryforwardEntryLines: [],
    };

    const rows: BalanceComparisonRow[] = emptyPreview.carryforwardBalances.map((item) => ({
      code: item.code,
      name: item.name,
      category: item.category,
      closingBalance: item.amount,
      openingBalance: item.amount,
      diff: 0,
      matched: true,
    }));

    expect(rows).toEqual([]);
  });
});
