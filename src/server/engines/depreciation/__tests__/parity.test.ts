import { describe, expect, it } from 'vitest';
import { monthlyDepreciation } from '@/lib/finance/fixedAssets/schedule';
import { calculateSchedule } from '../calc';

export const parityCases = [
  { cost: 1200000, residual: 0, years: 1, method: 'STRAIGHT_LINE', month: '2026-01' },
  { cost: 100, residual: 0, years: 1, method: 'STRAIGHT_LINE', month: '2026-12' },
  { cost: 10000000, residual: 1000, years: 5, method: 'DECLINING_BALANCE', month: '2026-01' },
  { cost: 10000000, residual: 1000, years: 5, method: 'DECLINING_BALANCE', month: '2026-12' },
  { cost: 10000000, residual: 1000, years: 5, method: 'DECLINING_BALANCE', month: '2027-01' },
  { cost: 10000000, residual: 1000, years: 5, method: 'DECLINING_BALANCE', month: '2030-12' },
] as const;

describe('legacy depreciation executed parity', () => {
  it.each(parityCases)('$method $cost $month', (sample) => {
    const old = monthlyDepreciation({
      cost: sample.cost, residual_value: sample.residual,
      useful_life_years: sample.years, method: sample.method, acquired_at: '2026-01-01',
    }, sample.month);
    const observed = [100000, 12, 375833, 375837, 206333, 75616];
    expect(old.amount).toBe(observed[parityCases.indexOf(sample)]);
    const rows = calculateSchedule({
      cost: BigInt(sample.cost), residual: BigInt(sample.residual),
      lifeMonths: sample.years * 12, method: sample.method, acquiredOn: '2026-01-01',
    });
    expect(rows.find((row) => row.month === sample.month)?.amount).toBe(BigInt(old.amount));
  });
});
