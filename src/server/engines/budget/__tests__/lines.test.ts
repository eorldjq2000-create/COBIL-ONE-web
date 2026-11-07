import { describe, expect, it } from 'vitest';
import { calculateLines } from '../calcLines';
import type { BudgetData } from '../types';

function data(): BudgetData {
  return {
    header: { id: 'budget', fiscal_year_id: 'year', branch_id: null, tax_unit_id: null,
      status: 'ACTIVE', control_mode: 'BLOCK' },
    period: { period_no: 5, starts_on: '2026-05-01', ends_on: '2026-05-31', status: 'OPEN' },
    lines: [{ id: 'line', account_id: '811', dimension_id: null, amount_krw: '100' }],
    sources: { journals: [], expenses: [], cards: [], claims: [] }, controlMode: 'BLOCK',
  };
}

describe('budget line aggregation', () => {
  it('rejects duplicate null dimensions rather than multiplying actuals', () => {
    const input = data();
    input.lines.push({ ...input.lines[0], id: 'duplicate' });
    expect(() => calculateLines(input)).toThrow();
  });
  it('keeps unbudgeted costs visible and refuses an uncovered request', () => {
    const input = data();
    const row = { id: 'x', date: '2026-05-01', account_id: '812', dimension_id: null, amount_krw: '20' };
    input.sources.journals.push({ ...row, source_type: null, source_id: null });
    expect(calculateLines(input)).toMatchObject({ unbudgeted_actual_krw: '20', unbudgeted_count: 1 });
    expect(() => calculateLines(input, [row])).toThrow();
  });
  it('does not hide an over-budget department behind another department credit', () => {
    const input = data();
    input.lines.push({ ...input.lines[0], id: 'line2', dimension_id: 'department', amount_krw: '100' });
    input.sources.journals.push(
      { id: 'a', date: '2026-05-01', account_id: '811', dimension_id: null, amount_krw: '101', source_type: null, source_id: null },
      { id: 'b', date: '2026-05-01', account_id: '811', dimension_id: 'department', amount_krw: '-50', source_type: null, source_id: null },
    );
    expect(calculateLines(input)).toMatchObject({ allowed: false, summary: { actual_krw: '51', level: 'BLOCK' } });
  });
});
