import { describe, expect, it } from 'vitest';
import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums';
import { computeEmployerInsuranceShares } from '@/lib/hr/insurance/premiumLedger.logic';
import { calcMonthlyIncomeTax } from '@/lib/payroll/incomeTax';
import { calculateInsurance } from '../calcInsurance';
import { calculateIncomeTax } from '../calcIncomeTax';
import { calculatePayroll } from '../calc';

const cases = [
  ['3000000', '2026-02-28', 1, 0, '74350', '7430', '142500'],
  ['5100000', '2026-03-01', 3, 2, '204920', '20490', '242250'],
  ['10000000', '2026-07-01', 1, 0, '1507400', '150740', '313020'],
  ['14000001', '2026-12-31', 12, 3, '2248680', '224860', '313020'],
  ['410001', '2026-07-01', 1, 0, '0', '0', '19470'],
] as const;

describe('original payroll parity', () => {
  it.each(cases)('matches executed legacy output for %s on %s',
    (amount, date, dependents, children, income, local, pension) => {
      const oldWorker = computeStatutoryInsurance({
        insurableBase: Number(amount), payDate: date, applyPensionFloor: true,
      });
      const oldEmployer = computeEmployerInsuranceShares(Number(amount), date);
      const oldTax = calcMonthlyIncomeTax({
        monthlyTaxablePay: Number(amount), payDate: date, dependents, children8to20: children,
      });
      const insurance = calculateInsurance(BigInt(amount), date, [
        { insurance_type: 'PENSION', monthly_compensation_krw: null },
        { insurance_type: 'HEALTH', monthly_compensation_krw: null },
        { insurance_type: 'EMPLOYMENT', monthly_compensation_krw: null },
      ]);
      expect(insurance.worker).toEqual({
        pension: BigInt(oldWorker.pension), health: BigInt(oldWorker.health),
        longTermCare: BigInt(oldWorker.longTermCare), employment: BigInt(oldWorker.employmentWorker),
      });
      expect(insurance.employer).toEqual({
        pension: BigInt(oldEmployer.pension), health: BigInt(oldEmployer.health),
        longTermCare: BigInt(oldEmployer.ltc), employment: BigInt(oldEmployer.employment), industrial: null,
      });
      expect(insurance.worker.pension.toString()).toBe(pension);
      const tax = calculateIncomeTax(BigInt(amount), date, { dependents, children, rate: 100 });
      expect(tax).toEqual({ incomeTax: BigInt(oldTax.incomeTax), localTax: BigInt(oldTax.localTax) });
      expect(tax).toEqual({ incomeTax: BigInt(income), localTax: BigInt(local) });
    });
});

describe('bigint boundaries and invalid input', () => {
  const fixed = (amount: string, taxable = true, code = 'BASE') => ({
    id: code, code, component_type: 'EARNING' as const, taxable,
    formula: { kind: 'FIXED' as const, amount_krw: amount },
  });
  const compute = (components: ReturnType<typeof fixed>[]) => calculatePayroll({
    components, profiles: [], attendance: [], payDate: '2026-11-30',
    tax: { dependents: 1, children: 0, rate: 100 },
  });

  it('calculates taxable, non-taxable, deductions and net from actual components', () => {
    const result = compute([fixed('3000000'), fixed('300000', false, 'MEALS')]);
    expect(result.taxable).toBe(BigInt('3100000'));
    expect(result.nonTaxable).toBe(BigInt('200000'));
    expect(result.gross).toBe(BigInt('3300000'));
    expect(result.net).toBe(result.gross - result.deductions);
  });

  it('keeps zero exactly zero', () => {
    expect(compute([fixed('0')])).toMatchObject({
      gross: BigInt(0), deductions: BigInt(0), net: BigInt(0),
    });
  });

  it.each(['-1', '', ' ', '1.1', '9223372036854775808'])('rejects malformed money %s', (value) => {
    expect(() => compute([fixed(value)])).toThrow();
  });

  it('handles bigint maximum without floating-point loss, and rejects aggregate overflow', () => {
    expect(compute([fixed('9223372036854775807')]).gross).toBe(BigInt('9223372036854775807'));
    expect(() => compute([fixed('9223372036854775807'), fixed('1', false, 'OTHER')])).toThrow();
  });

  it('requires a configured industrial rate for an enrolled industrial profile', () => {
    expect(() => calculateInsurance(BigInt(1000000), '2026-11-30', [
      { insurance_type: 'INDUSTRIAL', monthly_compensation_krw: null },
    ])).toThrow();
  });

  it('uses explicit industry rate and never deducts employer premiums from wages', () => {
    const result = calculateInsurance(BigInt(1000000), '2026-11-30', [
      { insurance_type: 'INDUSTRIAL', monthly_compensation_krw: null, industrial_rate_ppm: 15000 },
    ]);
    expect(result.employer.industrial).toBe(BigInt(15000));
    expect(Object.values(result.worker).every((value) => value === BigInt(0))).toBe(true);
  });

  it('rejects unsupported years rather than silently reusing rates', () => {
    expect(() => calculateInsurance(BigInt(1), '2027-01-01', [])).toThrow();
  });

  it('truncates income tax and local tax to ten won at fractional boundaries', () => {
    for (const amount of [10000001, 14000001, 28000001, 30000001, 45000001, 87000001]) {
      for (const rate of [80, 100, 120] as const) {
        const old = calcMonthlyIncomeTax({ monthlyTaxablePay: amount, payDate: '2026-11-30', withholdingRate: rate });
        expect(calculateIncomeTax(BigInt(amount), '2026-11-30', { dependents: 1, children: 0, rate }))
          .toEqual({ incomeTax: BigInt(old.incomeTax), localTax: BigInt(old.localTax) });
      }
    }
  });
});
