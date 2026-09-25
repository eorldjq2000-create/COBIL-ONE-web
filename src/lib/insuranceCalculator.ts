import { getStatutoryRates } from '@/lib/payroll/statutoryRates';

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
  payDate?: Date | string
): InsuranceDeductionResult {
  const safeSalary = Math.max(0, grossSalary);
  const rates = getStatutoryRates(payDate);

  // 1. 국민연금: 상한/하한 제한 후 적용 (10원 미만 절사)
  const pensionSalary = Math.min(rates.pensionCap, Math.max(rates.pensionFloor, safeSalary));
  const nationalPension = Math.floor(Number((pensionSalary * rates.pensionRate).toFixed(4)) / 10) * 10;

  // 2. 건강보험: 10원 미만 절사
  const healthInsurance = Math.floor(Number((safeSalary * rates.healthRate).toFixed(4)) / 10) * 10;

  // 3. 장기요양보험료: 건강보험료 산출액 기준 (10원 미만 절사)
  const longTermCare = Math.floor(Number((healthInsurance * rates.longTermCareRate).toFixed(4)) / 10) * 10;

  // 4. 고용보험: 근로자 및 사업주 (10원 미만 절사)
  const employmentInsuranceWorker = Math.floor(Number((safeSalary * rates.employmentRate).toFixed(4)) / 10) * 10;
  const employmentInsuranceEmployer = Math.floor(Number((safeSalary * 0.0025).toFixed(4)) / 10) * 10;

  // 5. 근로소득세 약식(약 2.5%) & 지방소득세 (근로소득세의 10%)
  const incomeTax = Math.floor((safeSalary * 0.025) / 10) * 10;
  const localIncomeTax = Math.floor(incomeTax * 0.1);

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
