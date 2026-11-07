import { describe, expect, it } from 'vitest';
import { calculateSchedule } from '../calc';

const asset = {
  cost: BigInt(1200000), residual: BigInt(0), lifeMonths: 12,
  method: 'STRAIGHT_LINE' as const, acquiredOn: '2026-01-15',
};
const sum = (rows: ReturnType<typeof calculateSchedule>) =>
  rows.reduce((total, row) => total + row.amount, BigInt(0));

describe('bigint depreciation boundaries', () => {
  it('zero and equal residual produce zero amounts', () => {
    expect(sum(calculateSchedule({ ...asset, cost: BigInt(0) }))).toBe(BigInt(0));
    expect(sum(calculateSchedule({ ...asset, residual: asset.cost }))).toBe(BigInt(0));
  });

  it.each([
    { cost: BigInt(-1) }, { residual: BigInt(-1) }, { residual: BigInt(1200001) },
    { cost: BigInt('9223372036854775808') }, { lifeMonths: 0 }, { lifeMonths: 1201 },
    { acquiredOn: '2026-02-30' }, { acquiredOn: '9999-12-01' },
  ])('rejects invalid input case %#', (change) => {
    expect(() => calculateSchedule({ ...asset, ...change })).toThrow();
  });

  it.each(['STRAIGHT_LINE', 'DECLINING_BALANCE'] as const)('keeps int64 precision for %s', (method) => {
    const rows = calculateSchedule({ ...asset, cost: BigInt('9223372036854775807'), method, lifeMonths: 60 });
    expect(sum(rows)).toBe(BigInt('9223372036854775807'));
    expect(rows.at(-1)?.bookValueAfter).toBe(BigInt(0));
    expect(rows.every((row) => row.amount >= BigInt(0) && row.bookValueAfter >= BigInt(0))).toBe(true);
  });

  it('rounds half up and adjusts the final partial service year', () => {
    expect(calculateSchedule({ ...asset, cost: BigInt(6) })[0].amount).toBe(BigInt(1));
    const rows = calculateSchedule({ ...asset, method: 'DECLINING_BALANCE', lifeMonths: 13, residual: BigInt(7) });
    expect(sum(rows)).toBe(BigInt(1199993));
    expect(rows.at(-1)?.bookValueAfter).toBe(BigInt(7));
  });

  it('uses KST business month ends across leap years and December', () => {
    const rows = calculateSchedule({ ...asset, acquiredOn: '2023-12-31', lifeMonths: 3 });
    expect(rows.map((row) => row.postingDate)).toEqual(['2023-12-31', '2024-01-31', '2024-02-29']);
  });

  it('impairment reduces following months and preserves posted prefix amounts', () => {
    const rows = calculateSchedule(asset, [
      { type: 'IMPAIRMENT', date: '2026-03-10', amount: BigInt(450000) },
    ], [{ month: '2026-01', amount: BigInt(90000) }]);
    expect(rows[0].amount).toBe(BigInt(90000));
    expect(rows[2].amount).toBe(BigInt(100000));
    expect(rows[3].amount).toBe(BigInt(51111));
    expect(sum(rows)).toBe(BigInt(750000));
    expect(rows.at(-1)?.bookValueAfter).toBe(BigInt(0));
  });

  it('disposal stops depreciation after the event month', () => {
    const rows = calculateSchedule(asset, [{ type: 'DISPOSAL', date: '2026-03-31', amount: null }]);
    expect(rows.slice(0, 3).map((row) => row.amount)).toEqual([BigInt(100000), BigInt(100000), BigInt(100000)]);
    expect(rows.slice(3).every((row) => row.amount === BigInt(0))).toBe(true);
  });

  it.each([
    { type: 'IMPAIRMENT', date: '2026-03-01', amount: null },
    { type: 'IMPAIRMENT', date: '2026-03-01', amount: BigInt(-1) },
    { type: 'IMPAIRMENT', date: '2026-03-01', amount: BigInt(1000000) },
    { type: 'DISPOSAL', date: '2025-12-31', amount: null },
    { type: 'unknown', date: '2026-03-01', amount: null },
  ])('rejects inconsistent events case %#', (event) => {
    expect(() => calculateSchedule(asset, [event])).toThrow();
  });
});
