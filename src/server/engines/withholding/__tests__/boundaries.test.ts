import { describe, expect, it } from 'vitest';
import { computeYearEnd } from '../calcYearEnd';
import { calculateFiling } from '../calcFiling';

describe('withholding bigint boundaries', () => {
  it('clamps negative legacy annual inputs and retains refund signs', () => {
    const r = computeYearEnd({ taxablePay: BigInt(-1), paidTax: BigInt(101), localTaxPaid: BigInt(11) },
      { dependents_count: 1 });
    expect(r.determinedTax).toBe(BigInt(0));
    expect(r.settlement).toBe(BigInt(-101));
    expect(r.localSettlement).toBe(BigInt(-11));
    expect(r.warnings.length).toBeGreaterThan(1);
  });
  it('calculates exactly above Number.MAX_SAFE_INTEGER through bigint max', () => {
    const r = computeYearEnd({ taxablePay: BigInt('9223372036854775807'), paidTax: BigInt(0),
      localTaxPaid: BigInt(0) }, { dependents_count: 1 });
    expect(r.earnedIncomeDeduction).toBe(BigInt(20000000));
    expect(r.taxBase).toBe(BigInt('9223372036833275807'));
    expect(r.calculatedTax).toBe(BigInt('4150517416509034110'));
    expect(r.determinedTax).toBe(BigInt('4150517416508704110'));
  });
  it('truncates tax fractions to tens and leaves actual prepaid tax intact', () => {
    const r = computeYearEnd({ taxablePay: BigInt(80000019), paidTax: BigInt(8000001),
      localTaxPaid: BigInt(800001) }, { dependents_count: 1 });
    expect(r.calculatedTax % BigInt(10)).toBe(BigInt(0));
    expect(r.determinedLocalTax % BigInt(10)).toBe(BigInt(0));
    expect(r.settlement).toBe(BigInt(1149999));
  });
  it('rejects invalid money and aggregate overflow', () => {
    expect(() => calculateFiling([{ gross: BigInt(-1), incomeTax: BigInt(0), localTax: BigInt(0) }],
      '2026-01')).toThrow();
    expect(() => calculateFiling([
      { gross: BigInt('9223372036854775807'), incomeTax: BigInt(0), localTax: BigInt(0) },
      { gross: BigInt(1), incomeTax: BigInt(0), localTax: BigInt(0) },
    ], '2026-01')).toThrow();
    expect(() => computeYearEnd({ taxablePay: BigInt('9223372036854775808'), paidTax: BigInt(0) },
      { dependents_count: 1 })).toThrow();
  });
  it('normalizes tax classification and handles resignation period boundaries', () => {
    const base = { gross: BigInt(1), incomeTax: BigInt(0), localTax: BigInt(0) };
    const r = calculateFiling([{ ...base, taxType: ' daily ' },
      { ...base, resignedAt: '2026-01-31' },
      { ...base, resignedAt: '2026-02-01' }], '2026-01');
    expect(r.rows.map((row) => row.people)).toEqual([1, 1, 1, 0, 0]);
  });
});
