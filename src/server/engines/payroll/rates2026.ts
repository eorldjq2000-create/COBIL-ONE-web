import { validateDate } from './schema';

// Source: src/lib/payroll/statutoryRates.ts:57-85; employerRates2026.ts:27-47.
// Preserve the legacy 2026 draft policy; amounts and rates use integer ratios.
export function rates2026(date: string) {
  validateDate(date);
  const secondHalf = date >= '2026-07-01';
  return {
    version: '2026.1-draft', verified: false,
    pensionPpm: BigInt(47500), pensionCap: BigInt(secondHalf ? '6590000' : '6370000'),
    pensionFloor: BigInt(secondHalf ? '410000' : '400000'),
    healthPpm: BigInt(35950), longTermCarePpm: BigInt(131400),
    employmentWorkerPpm: BigInt(9000), employmentEmployerPpm: BigInt(11500),
    mealLimit: BigInt(200000),
  };
}
