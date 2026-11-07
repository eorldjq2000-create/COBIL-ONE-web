import { describe, expect, it } from 'vitest';
import { calcRate, evaluateRequest } from '@/lib/finance/budgetControl';
import { calculateBudget } from '../calc';

const cases = [
  { allocated: 100000, actual: 70000, requested: 10000, level: 'NOTIFY', pct: 80 },
  { allocated: 100000, actual: 95000, requested: 5000, level: 'BLOCK', pct: 100 },
  { allocated: 1000, actual: 1051, requested: 0, level: 'BLOCK', pct: 105.1 },
  { allocated: 3, actual: -1, requested: 0, level: 'NONE', pct: -33.4 },
] as const;

function legacy(sample: typeof cases[number]) {
  return evaluateRequest({
    line: { id: 'legacy', year: '2026', total_allocated: sample.allocated, block_from_pct: 100 },
    policy: { controlled_accounts: ['811'], quick_expense: { single_max: 50000, monthly_max: 300000 } },
    deptJournals: [{
      date: '2026-05-01', status: 'POSTED',
      lines: [{ account_code: '811', debit: Math.max(sample.actual, 0), credit: Math.max(-sample.actual, 0) }],
    }],
    accountCode: '811', date: '2026-05-02', amount: sample.requested,
  });
}

describe('budget legacy execution evidence', () => {
  it.each(cases)('executes the old pure function: $allocated / $actual / $requested', (sample) => {
    const result = legacy(sample);
    console.info('BUDGET_LEGACY_PARITY', JSON.stringify({ ...sample, result }));
    expect(result).toEqual({
      level: sample.level, scope: sample.level === 'NONE' ? null : 'DEPARTMENT',
      line_id: 'legacy', projected_pct: sample.pct,
    });
    expect(calcRate(sample.actual + sample.requested, sample.allocated)).toBe(sample.pct);
  });
  it.each(cases)('matches the old function with bigint: $actual + $requested', (sample) => {
    const previous = legacy(sample);
    const result = calculateBudget({
      allocated: String(sample.allocated), actual: String(sample.actual),
      requested: String(sample.requested), controlMode: 'BLOCK',
    });
    expect(result.level).toBe(previous.level);
    expect(result.projected_pct).toBe(previous.projected_pct?.toFixed(1));
  });
});
