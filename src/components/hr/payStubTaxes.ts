import { PayrollSettings } from '../PayrollSettingsModal';
import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums';
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax';
import { freelancerWithholding, ALBA_INSURANCE_TAX_TYPES } from '@/lib/payroll/withholding';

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
    otherDeduction?: number;
    [key: string]: any;
  },
  settings: PayrollSettings,
  payDate?: Date | string,
  opts?: { taxType?: string | null; totalOnly?: boolean }
) {
  const effectivePayDate = payDate || new Date();
  const taxType = opts?.taxType;
  const totalPay =
    Number(vals.baseSalary || 0) +
    Number(vals.bonus || 0) +
    Number(vals.meals || 0) +
    Number(vals.carAllowance || 0) +
    Number(vals.childAllowance || 0) +
    Number(vals.tenureAllowance || 0) +
    Number(vals.otherAllowance || 0);

  const otherDeduction = opts?.totalOnly ? 0 : (vals.otherDeduction ?? 0);

  if (taxType === 'FREELANCER_3_3') {
    const { incomeTax, localTax } = freelancerWithholding(totalPay);
    return {
      ...vals,
      pension: 0,
      health: 0,
      longTermCare: 0,
      employment: 0,
      incomeTax,
      localTax,
      otherDeduction,
    };
  }

  if (taxType && ALBA_INSURANCE_TAX_TYPES.has(taxType)) {
    const taxable = computeTaxablePay(vals);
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

    return {
      ...vals,
      pension,
      health,
      longTermCare,
      employment,
      incomeTax: 0,
      localTax: 0,
      otherDeduction,
    };
  }

  if (taxType === 'NONE') {
    return {
      ...vals,
      pension: 0,
      health: 0,
      longTermCare: 0,
      employment: 0,
      incomeTax: 0,
      localTax: 0,
      otherDeduction,
    };
  }

  const taxable = computeTaxablePay(vals);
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

  const generalOtherDeduction = opts?.totalOnly ? 0 : vals.otherDeduction;

  const result: any = {
    ...vals,
    pension,
    health,
    longTermCare,
    employment,
    incomeTax,
    localTax,
  };
  if (generalOtherDeduction !== undefined) {
    result.otherDeduction = generalOtherDeduction;
  }
  return result;
}
