import { describe, expect, it } from 'vitest';
import { agingBucketOf, calcDaysDiff } from '@/lib/finance/agingBuckets';
import { calculatePayableBalance } from '@/lib/finance/supplierLedger';

export const legacyBalances = [
  { amounts: [100000, -40000], expected: 60000 },
  { amounts: [100000, -100000], expected: 0 },
  { amounts: [100000, -120000], expected: -20000 },
];

describe('PGR5 openitem legacy execution evidence', () => {
  it.each(legacyBalances)('executes the old balance function: $expected', ({ amounts, expected }) => {
    const actual = calculatePayableBalance(amounts.map(amount => ({ amount })));
    console.log('legacy balance', JSON.stringify({ amounts, actual }));
    expect(actual).toBe(expected);
  });

  it.each([
    ['2026-11-07', 'CURRENT', 0],
    ['2026-10-08', '1_30', 30],
    ['2026-10-07', '31_60', 31],
    ['2026-09-08', '31_60', 60],
    ['2026-09-07', '61_90', 61],
    ['2026-08-09', '61_90', 90],
    ['2026-08-08', 'OVER_90', 91],
  ] as const)('executes the old aging boundary for %s', (due, expected, days) => {
    const actualDays = calcDaysDiff('2026-11-07', due);
    const actual = agingBucketOf(actualDays);
    console.log('legacy aging', JSON.stringify({ due, actualDays, actual }));
    expect(actualDays).toBe(days);
    expect(actual).toBe(expected);
  });
});
