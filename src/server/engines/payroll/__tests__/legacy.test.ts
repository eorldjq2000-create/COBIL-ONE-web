import { describe, expect, it } from 'vitest';
import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums';
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax';
import { computeEmployerInsuranceShares } from '@/lib/hr/insurance/premiumLedger.logic';

export const legacyCases = [
  { base: 3000000, meals: 200000, date: '2026-02-28', dependents: 1, children: 0 },
  { base: 5000000, meals: 300000, date: '2026-03-01', dependents: 3, children: 2 },
  { base: 10000000, meals: 0, date: '2026-07-01', dependents: 1, children: 0 },
  { base: 14000001, meals: 0, date: '2026-12-31', dependents: 12, children: 3 },
  { base: 410001, meals: 0, date: '2026-07-01', dependents: 1, children: 0 },
];

export function runLegacy(input: typeof legacyCases[number]) {
  const taxable = computeTaxablePay({ base_salary: input.base, meals: input.meals });
  return {
    taxable,
    worker: computeStatutoryInsurance({
      insurableBase: taxable, payDate: input.date, applyPensionFloor: true,
    }),
    employer: computeEmployerInsuranceShares(taxable, input.date),
    tax: calcMonthlyIncomeTax({
      monthlyTaxablePay: taxable, payDate: input.date,
      dependents: input.dependents, children8to20: input.children,
    }),
  };
}

describe('legacy execution evidence', () => {
  it('executes the original pure functions before porting', () => {
    const rows = legacyCases.map((input) => ({ input, output: runLegacy(input) }));
    console.log('PGR5_PAY_LEGACY', JSON.stringify(rows));
    expect(rows).toHaveLength(5);
    expect(rows[0].output.worker.pension).toBe(142500);
    expect(rows[0].output.employer.industrial).toBeNull();
  });
});
