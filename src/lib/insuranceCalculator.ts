import { getStatutoryRates } from '@/lib/payroll/statutoryRates';
import { calcMonthlyIncomeTax } from '@/lib/payroll/incomeTax';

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
  const rates = getStatutoryRates(payDate);

  // 1. 국민연금: 상한/하한 제한 후 적용 (10원 미만 절사)
  const pensionSalary = Math.min(
    rates.pensionCap,
    Math.max(rates.pensionFloor, safeSalary)
  );
  const nationalPension =
    Math.floor(Number((pensionSalary * rates.pensionRate).toFixed(4)) / 10) * 10;

  // 2. 건강보험: 10원 미만 절사
  const healthInsurance =
    Math.floor(Number((safeSalary * rates.healthRate).toFixed(4)) / 10) * 10;

  // 3. 장기요양보험료: 건강보험료 산출액 기준 (10원 미만 절사)
  const longTermCare =
    Math.floor(
      Number((healthInsurance * rates.longTermCareRate).toFixed(4)) / 10
    ) * 10;

  // 4. 고용보험: 근로자 및 사업주 (10원 미만 절사)
  const employmentInsuranceWorker =
    Math.floor(Number((safeSalary * rates.employmentRate).toFixed(4)) / 10) *
    10;
  const employmentInsuranceEmployer =
    Math.floor(Number((safeSalary * 0.0025).toFixed(4)) / 10) * 10;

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
