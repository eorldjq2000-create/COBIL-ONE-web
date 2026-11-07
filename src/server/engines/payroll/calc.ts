import { calculateInsurance, InsuranceProfile } from './calcInsurance';
import { calculateIncomeTax } from './calcIncomeTax';
import { checked, formula, invalidInput, TaxOptions, ZERO } from './schema';
import { rates2026 } from './rates2026';

export interface Component {
  id: string;
  code: string;
  component_type: 'EARNING' | 'DEDUCTION';
  taxable: boolean;
  formula: unknown;
}
export interface Attendance {
  worked_minutes: number;
  overtime_minutes: number;
}
export interface PayrollInput {
  components: Component[];
  profiles: InsuranceProfile[];
  attendance: Attendance[];
  payDate: string;
  tax: TaxOptions;
}
export interface CalculatedLine {
  componentId: string | null;
  code: string;
  kind: 'COMPONENT' | 'STATUTORY' | 'EMPLOYER';
  direction: 'EARNING' | 'DEDUCTION' | 'EMPLOYER';
  amount: bigint;
  basis: Record<string, unknown>;
}

export function calculatePayroll(input: PayrollInput) {
  const rates = rates2026(input.payDate);
  if (!input.components.length) invalidInput();
  let taxable = ZERO;
  let nonTaxable = ZERO;
  let configuredDeduction = ZERO;
  let exemptMeals = ZERO;
  const lines: CalculatedLine[] = [];
  const seen = new Set<string>();
  for (const component of input.components) {
    if (seen.has(component.code)) invalidInput();
    seen.add(component.code);
    const parsed = formula.safeParse(component.formula);
    if (!parsed.success) invalidInput();
    const terms = parsed.data;
    let amount = BigInt(terms.amount_krw);
    if (terms.kind !== 'FIXED') {
      if (!input.attendance.length || component.component_type !== 'EARNING') invalidInput();
      const field = terms.kind === 'WORKED_MINUTES' ? 'worked_minutes' : 'overtime_minutes';
      const minutes = input.attendance.reduce((sum, day) => {
        if (!Number.isSafeInteger(day[field]) || day[field] < 0) invalidInput();
        return sum + BigInt(day[field]);
      }, ZERO);
      amount = amount * minutes / BigInt(60);
    }
    checked(amount);
    let exempt = ZERO;
    if (component.component_type === 'EARNING') {
      // Source: src/lib/payroll/incomeTax.ts:128-148 (monthly meal exemption).
      if (component.code === 'MEALS' || terms.tax_category === 'MEALS') {
        const remaining = rates.mealLimit - exemptMeals;
        exempt = amount < remaining ? amount : remaining;
        exemptMeals += exempt;
      } else if (!component.taxable) exempt = amount;
      taxable = checked(taxable + amount - exempt);
      nonTaxable = checked(nonTaxable + exempt);
    } else if (component.component_type === 'DEDUCTION') {
      configuredDeduction = checked(configuredDeduction + amount);
    } else invalidInput();
    lines.push({
      componentId: component.id, code: component.code, kind: 'COMPONENT',
      direction: component.component_type, amount,
      basis: { formula: terms,
        taxable_krw: (component.component_type === 'EARNING' ? amount - exempt : ZERO).toString(),
        non_taxable_krw: exempt.toString() },
    });
  }
  const insurance = calculateInsurance(taxable, input.payDate, input.profiles);
  const tax = calculateIncomeTax(taxable, input.payDate, input.tax);
  for (const [code, amount] of Object.entries({ ...insurance.worker, ...tax })) {
    lines.push({ componentId: null, code, kind: 'STATUTORY', direction: 'DEDUCTION', amount, basis: {} });
  }
  for (const [code, amount] of Object.entries(insurance.employer)) {
    if (amount !== null) lines.push({ componentId: null, code, kind: 'EMPLOYER', direction: 'EMPLOYER', amount, basis: {} });
  }
  const gross = checked(taxable + nonTaxable);
  const deductions = checked(configuredDeduction + Object.values(insurance.worker).reduce((a, b) => a + b, ZERO)
    + tax.incomeTax + tax.localTax);
  const net = checked(gross - deductions);
  const employerTotal = checked(Object.values(insurance.employer).reduce<bigint>((a, b) => a + (b ?? ZERO), ZERO));
  return { taxable, nonTaxable, gross, deductions, net, insurance, tax, employerTotal, lines };
}
