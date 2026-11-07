import { describe, expect, it } from 'vitest';
import { calculateVatSummary, type VatTransactionItem } from '@/lib/finance/vatParser';
import { calculateVat, type VatInput } from '../calc';

const cases = [
  { name: 'ordinary', amounts: [['SALES', 100000, 10000], ['PURCHASE', 40000, 4000]],
    expected: ['100000', '10000', '40000', '4000', '6000'] },
  { name: 'signed correction', amounts: [['SALES', 1000, 100], ['SALES', -200, -20], ['PURCHASE', 300, 30]],
    expected: ['800', '80', '300', '30', '50'] },
  { name: 'stored won fractions', amounts: [['SALES', 15, 2], ['SALES', 14, 1], ['PURCHASE', 5, 1]],
    expected: ['29', '3', '5', '1', '2'] },
] as const;

describe('legacy VAT observations (vatParser.ts:80-106)', () => {
  it.each(cases)('$name', ({ name, amounts, expected }) => {
    const items = amounts.map(([type, supplyAmount, vatAmount], index) => ({
      id: String(index), type, taxType: 'TAXABLE', supplyAmount, vatAmount,
      totalAmount: 0, businessName: '', businessNumber: '', date: '2026-01-01',
      source: 'MANUAL_EXCEL',
    })) as VatTransactionItem[];
    const observed = calculateVatSummary(items);
    expect(Object.values(observed).map(String)).toEqual(expected);
    const calculated = calculateVat(amounts.map(([direction, supply, tax], index) => ({
      id: `${name}-${index}`, direction, taxType: 'TAXABLE', deductible: true,
      taxCodeId: 'code', supplyAmount: String(supply), taxAmount: String(tax),
    })));
    expect(Object.values(calculated.summary).slice(0, 4).map(String)).toEqual(expected.slice(0, 4));
    expect(String(calculated.summary.netVatPayable)).toBe(expected[4]);
  });
});

const input = (change: Partial<VatInput> = {}): VatInput => ({
  id: 'a', direction: 'SALES', taxType: 'TAXABLE', deductible: true,
  taxCodeId: 'code', supplyAmount: '15', taxAmount: '2', ...change,
});

describe('exact won arithmetic and tax classification', () => {
  it('empty input produces zero totals', () => {
    expect(calculateVat([]).summary.netVatPayable).toBe(BigInt(0));
    expect(calculateVat([]).groups).toEqual([]);
  });
  it('separates taxable, zero rate, exempt and non-deductible purchases', () => {
    const result = calculateVat([
      input(), input({ id: 'b', taxType: 'ZERO_RATE', taxAmount: '0' }),
      input({ id: 'c', taxType: 'EXEMPT', taxAmount: '0' }),
      input({ id: 'd', direction: 'PURCHASE', deductible: false }),
      input({ id: 'e', direction: 'PURCHASE' }),
    ]);
    expect(result.groups).toHaveLength(5);
    expect(result.summary.purchaseVat).toBe(BigInt(4));
    expect(result.summary.deductibleVat).toBe(BigInt(2));
    expect(result.summary.nonDeductibleVat).toBe(BigInt(2));
    expect(result.summary.netVatPayable).toBe(BigInt(0));
  });
  it('preserves both signed bigint boundaries without floating point rounding', () => {
    const max = '9223372036854775807';
    const min = '-9223372036854775808';
    expect(String(calculateVat([input({ supplyAmount: max, taxAmount: '0' })])
      .summary.salesSupply)).toBe(max);
    expect(String(calculateVat([input({ supplyAmount: min, taxAmount: '0' })])
      .summary.salesSupply)).toBe(min);
    expect(calculateVat([input({ supplyAmount: '0', taxAmount: '0' })])
      .summary.salesSupply).toBe(BigInt(0));
  });
  it('rejects out of range inputs, totals and payable amounts', () => {
    expect(() => calculateVat([input({ supplyAmount: '9223372036854775808' })])).toThrow();
    expect(() => calculateVat([input({ supplyAmount: '9223372036854775807' }),
      input({ id: 'b', supplyAmount: '1' })])).toThrow();
    expect(() => calculateVat([input({ taxAmount: '9223372036854775807' }),
      input({ id: 'b', direction: 'PURCHASE', taxAmount: '-1' })])).toThrow();
  });
  it.each(['', ' ', '1.5', '1e3', '+1', ' 2', 'NaN'])('rejects malformed amount %j', (supplyAmount) => {
    expect(() => calculateVat([input({ supplyAmount })])).toThrow();
  });
  it('rejects duplicate invoices, missing classifications and nonzero exempt tax', () => {
    expect(() => calculateVat([input(), input()])).toThrow();
    expect(() => calculateVat([input({ taxType: 'EXEMPT' })])).toThrow();
    expect(() => calculateVat([input({ taxType: 'ZERO_RATE' })])).toThrow();
    expect(() => calculateVat([input({ direction: null as never })])).toThrow();
    expect(() => calculateVat([input({ deductible: null as never })])).toThrow();
  });
});
