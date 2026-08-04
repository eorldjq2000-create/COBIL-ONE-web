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

export function calculateDeductions(grossSalary: number): InsuranceDeductionResult {
  const safeSalary = Math.max(0, grossSalary);

  // 1. 국민연금: 상한액 6,170,000원 / 하한액 390,000원 제한 * 4.5%
  const pensionSalary = Math.min(6170000, Math.max(390000, safeSalary));
  const nationalPension = Math.floor((pensionSalary * 0.045) / 10) * 10;

  // 2. 건강보험: 3.545%
  const healthInsurance = Math.floor((safeSalary * 0.03545) / 10) * 10;

  // 3. 장기요양보험료: 건강보험료 산출액 * 12.95% (정밀 수식)
  const longTermCare = Math.floor((healthInsurance * 0.1295) / 10) * 10;

  // 4. 고용보험: 근로자 0.9% / 사업주 0.25%
  const employmentInsuranceWorker = Math.floor((safeSalary * 0.009) / 10) * 10;
  const employmentInsuranceEmployer = Math.floor((safeSalary * 0.0025) / 10) * 10;

  // 5. 근로소득세 약식(약 2.5%) & 지방소득세 (근로소득세의 10%)
  const incomeTax = Math.floor((safeSalary * 0.025) / 10) * 10;
  const localIncomeTax = Math.floor(incomeTax * 0.1);

  const totalWorkerDeductions = nationalPension + healthInsurance + longTermCare + employmentInsuranceWorker + incomeTax + localIncomeTax;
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
