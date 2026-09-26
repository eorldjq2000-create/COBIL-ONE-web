import { PayrollSettings } from '../PayrollSettingsModal';
import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums';
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax';

export function updateCalculatedTaxes(
  vals: {
    baseSalary: number;
    bonus: number;
    meals: number;
    carAllowance: number;
    childAllowance: number;
    tenureAllowance: number;
    otherAllowance: number;
    dependents?: number;
    children8to20?: number;
    withholdingRate?: number;
    [key: string]: any;
  },
  settings: PayrollSettings,
  payDate?: Date | string
) {
  const taxable = computeTaxablePay(vals);
  const effectivePayDate = payDate || new Date();

  const {
    pension,
    health,
    longTermCare,
    employmentWorker: employment,
  } = computeStatutoryInsurance({
    insurableBase: taxable,
    payDate: effectivePayDate,
    settings,
  });

  const { incomeTax, localTax } = calcMonthlyIncomeTax({
    monthlyTaxablePay: taxable,
    dependents: vals.dependents,
    children8to20: vals.children8to20,
    withholdingRate: vals.withholdingRate,
    payDate: effectivePayDate,
  });

  return {
    ...vals,
    pension,
    health,
    longTermCare,
    employment,
    incomeTax,
    localTax,
  };
}
