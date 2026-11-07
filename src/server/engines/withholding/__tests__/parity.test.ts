import { describe, expect, it } from 'vitest';
import { computeSettlement } from '@/lib/hr/yearEnd/computeSettlement.logic';
import { TAX_TABLE_2026 } from '@/lib/hr/yearEnd/taxTable2026';
import { aggregateWithholding } from '@/lib/hr/withholding/aggregator';
import { computeYearEnd } from '../calcYearEnd';
import { calculateFiling } from '../calcFiling';

const annualCases = [
  { taxablePay: 0, paidTax: 0, localTaxPaid: 0 },
  { taxablePay: 36_000_000, pension: 1_620_000, health: 1_260_000,
    ltc: 160_000, employment: 324_000, paidTax: 1_200_000, localTaxPaid: 120_000 },
  { taxablePay: 80_000_019, paidTax: 8_000_001, localTaxPaid: 800_001 },
];
const deductions = [
  { dependents_count: 1, children_8_20: 0 },
  { dependents_count: 2, children_8_20: 1 },
  { dependents_count: 1, children_8_20: 0 },
];
const monthlyCases = [
  [],
  [{ id: 'one', gross_amount: 3_000_000, income_tax: 100_000, local_tax: 10_000 }],
  [{ id: 'daily', tax_type: 'daily', gross_amount: 99_999,
    income_tax: 123, local_tax: 12 },
  { id: 'business', tax_type: 'freelancer_3_3', gross_amount: 1_000_000,
    income_tax: 30_000, local_tax: 3_000 }],
];

const observed = [
  [0, 1_500_000, 0, 0, 0, 130_000, 0, 0, 0, 0, 0, 0],
  [10_650_000, 3_000_000, 3_364_000, 18_986_000, 1_587_900,
    1_096_000, 491_900, 49_190, 1_200_000, -708_100, 120_000, -70_810],
  [13_750_000, 1_500_000, 0, 64_750_019, 9_780_000, 630_000,
    9_150_000, 915_000, 8_000_001, 1_149_999, 800_001, 114_999],
];
const fields = ['earnedIncomeDeduction', 'personalDeduction', 'insuranceDeduction',
  'taxBase', 'calculatedTax', 'taxCredits', 'determinedTax', 'determinedLocalTax',
  'paidTax', 'settlement', 'localTaxPaid', 'localSettlement'] as const;

describe('bigint parity with executed legacy functions', () => {
  it.each(annualCases.map((annual, i) => ({ annual, i })))('annual case $i', ({ annual, i }) => {
    const old = computeSettlement(annual, deductions[i], TAX_TABLE_2026);
    expect(fields.map((key) => old[key])).toEqual(observed[i]);
    const next = computeYearEnd({
      taxablePay: BigInt(annual.taxablePay), paidTax: BigInt(annual.paidTax),
      localTaxPaid: BigInt(annual.localTaxPaid), pension: BigInt(annual.pension ?? 0),
      health: BigInt(annual.health ?? 0), ltc: BigInt(annual.ltc ?? 0),
      employment: BigInt(annual.employment ?? 0),
    }, deductions[i]);
    for (const key of fields) expect(next[key]).toBe(BigInt(old[key]));
    expect(next.warnings).toEqual(old.warnings);
    expect(next.verified).toBe(false);
  });
  it.each(monthlyCases.map((payrolls, i) => ({ payrolls, i })))('monthly case $i', ({ payrolls }) => {
    const old = aggregateWithholding(payrolls, [], '2026-01');
    const next = calculateFiling(payrolls.map((p) => ({
      gross: BigInt(p.gross_amount), incomeTax: BigInt(p.income_tax),
      localTax: BigInt(p.local_tax), taxType: 'tax_type' in p ? p.tax_type : '',
    })), '2026-01');
    for (let i = 0; i < old.rows.length; i++) {
      expect(next.rows[i].code).toBe(old.rows[i].code);
      expect(next.rows[i].people).toBe(old.rows[i].people);
      for (const key of ['total_paid', 'income_tax', 'local_tax'] as const) {
        expect(next.rows[i][key]).toBe(BigInt(old.rows[i][key]));
        expect(next.total[key]).toBe(BigInt(old.total[key]));
      }
    }
  });
});
