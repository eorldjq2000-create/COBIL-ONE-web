import { describe, expect, it } from 'vitest';
import { agingBucketOf, calcDaysDiff } from '@/lib/finance/agingBuckets';
import { calculatePayableBalance } from '@/lib/finance/supplierLedger';
import { agingBucket, sumBalance, remainingAmount } from '../calc';

describe('openitem legacy parity', () => {
  it.each([
    [[100000, -40000], '60000'],
    [[100000, -100000], '0'],
    [[100000, -120000], '-20000'],
  ] as const)('preserves signed ledger balances %j', (amounts, expected) => {
    const old = calculatePayableBalance(amounts.map(amount => ({ amount })));
    expect(String(old)).toBe(expected);
    expect(sumBalance(amounts.map(amount => BigInt(amount))).toString()).toBe(expected);
  });

  it.each(['2026-11-08', '2026-11-07', '2026-10-08', '2026-10-07',
    '2026-09-08', '2026-09-07', '2026-08-09', '2026-08-08'])('preserves the old aging boundary %s', due => {
    const old = agingBucketOf(calcDaysDiff('2026-11-07', due));
    const expected = old === 'CURRENT' || old === '1_30' ? '0_30' : old;
    expect(agingBucket('2026-11-07', due)).toBe(expected);
  });

  it('preserves the legacy positive residual rule for both signs', () => {
    expect(remainingAmount(BigInt(100000), BigInt(40000))).toBe(BigInt(60000));
    expect(remainingAmount(BigInt(-100000), BigInt(40000))).toBe(BigInt(60000));
    expect(() => remainingAmount(BigInt(100000), BigInt(100001))).toThrow();
  });
});
