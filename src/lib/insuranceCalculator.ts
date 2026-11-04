import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums';
import { calcMonthlyIncomeTax } from '@/lib/payroll/incomeTax';
import { DEFAULT_EMPLOYER_STABILIZATION_RATE } from '@/lib/payroll/statutoryRates';

export interface InsuranceDeductionOptions {
  dependents?: number;
  children8to20?: number;
  withholdingRate?: number;
}

export interface InsuranceDeductionResult {
  grossSalary: number;
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentInsuranceWorker: number;
  employmentInsuranceEmployer: number;
  incomeTax: number;
  localIncomeTax: number;
  totalWorkerDeductions: number;
  takeHomePay: number;
}

export function calculateDeductions(
  grossSalary: number,
  payDate?: Date | string,
  opts?: InsuranceDeductionOptions
): InsuranceDeductionResult {
  const safeSalary = Math.max(0, grossSalary);

  const {
    pension: nationalPension,
    health: healthInsurance,
    longTermCare,
    employmentWorker: employmentInsuranceWorker,
  } = computeStatutoryInsurance({
    insurableBase: safeSalary,
    payDate,
    applyPensionFloor: true,
  });

  const employmentInsuranceEmployer =
    Math.floor(Number((safeSalary * DEFAULT_EMPLOYER_STABILIZATION_RATE).toFixed(4)) / 10) * 10;

  // 5. 근로소득세 (국세청 간이세액표) & 지방소득세
  const { incomeTax, localTax } = calcMonthlyIncomeTax({
    monthlyTaxablePay: safeSalary,
    dependents: opts?.dependents ?? 1,
    children8to20: opts?.children8to20 ?? 0,
    withholdingRate: opts?.withholdingRate ?? 100,
    payDate,
  });
  const localIncomeTax = localTax;

  const totalWorkerDeductions =
    nationalPension +
    healthInsurance +
    longTermCare +
    employmentInsuranceWorker +
    incomeTax +
    localIncomeTax;
  const takeHomePay = Math.max(0, safeSalary - totalWorkerDeductions);

  return {
    grossSalary: safeSalary,
    nationalPension,
    healthInsurance,
    longTermCare,
    employmentInsuranceWorker,
    employmentInsuranceEmployer,
    incomeTax,
    localIncomeTax,
    totalWorkerDeductions,
    takeHomePay,
  };
}
