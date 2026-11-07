import { describe, expect, it } from 'vitest';

describe('costing exact arithmetic', () => {
  it('rounds signed ties like the legacy Math.round without floating point', async () => {
    const { roundRatio, decimal, money } = await import('../calcMoney');
    expect(roundRatio(BigInt(1), BigInt(2))).toBe(BigInt(1));
    expect(roundRatio(BigInt(-1), BigInt(2))).toBe(BigInt(0));
    expect(roundRatio(BigInt(-3), BigInt(2))).toBe(BigInt(-1));
    expect(decimal('0', 6)).toBe(BigInt(0));
    expect(money(BigInt('9223372036854775807'))).toBe(BigInt('9223372036854775807'));
    expect(() => money(BigInt('9223372036854775808'))).toThrow();
    expect(() => decimal(' 1', 6)).toThrow();
    expect(() => decimal('1e3', 6)).toThrow();
    expect(() => roundRatio(BigInt(1), BigInt(0))).toThrow();
  });

  it('conserves every won when allocating a pool and finished goods/WIP', async () => {
    const { allocate, splitWip } = await import('../calcAllocation');
    expect(allocate(BigInt(2), [BigInt(1), BigInt(1), BigInt(1)]))
      .toEqual([BigInt(1), BigInt(1), BigInt(0)]);
    expect(allocate(BigInt(0), [BigInt(0)])).toEqual([BigInt(0)]);
    expect(() => allocate(BigInt(1), [BigInt(0)])).toThrow();
    expect(() => allocate(BigInt(-1), [BigInt(1)])).toThrow();
    expect(splitWip(BigInt(101), '1', '2')).toEqual({ finished: BigInt(51), wip: BigInt(50) });
    expect(splitWip(BigInt(0), '0', '1')).toEqual({ finished: BigInt(0), wip: BigInt(0) });
    expect(() => splitWip(BigInt(1), '-1', '2')).toThrow();
    expect(() => splitWip(BigInt(1), '3', '2')).toThrow();
  });
});
