import { checked, invalidInput, parseMoney, ZERO } from './schema';
import { rates2026 } from './rates2026';

export interface InsuranceProfile {
  insurance_type: string;
  monthly_compensation_krw: string | null;
  industrial_rate_ppm?: number | null;
}

const TEN = BigInt(10);
const MILLION = BigInt(1000000);
const premium = (base: bigint, ppm: bigint) => checked(base * ppm / MILLION / TEN * TEN);

// Sources: src/lib/payroll/insurancePremiums.ts:51-134;
// src/lib/hr/insurance/premiumLedger.logic.ts:67-112. Ten-won truncation is preserved.
export function calculateInsurance(taxable: bigint, date: string, profiles: InsuranceProfile[]) {
  checked(taxable);
  const rates = rates2026(date);
  const worker = { pension: ZERO, health: ZERO, longTermCare: ZERO, employment: ZERO };
  const employer = { ...worker, industrial: null as bigint | null };
  const seen = new Set<string>();
  for (const profile of profiles) {
    if (seen.has(profile.insurance_type)) invalidInput();
    seen.add(profile.insurance_type);
    const base = profile.monthly_compensation_krw === null
      ? taxable : parseMoney(profile.monthly_compensation_krw);
    switch (profile.insurance_type) {
      case 'PENSION': {
        const capped = base < rates.pensionFloor ? rates.pensionFloor
          : base > rates.pensionCap ? rates.pensionCap : base;
        worker.pension = base === ZERO ? ZERO : premium(capped, rates.pensionPpm);
        employer.pension = worker.pension;
        break;
      }
      case 'HEALTH':
        worker.health = premium(base, rates.healthPpm);
        worker.longTermCare = premium(worker.health, rates.longTermCarePpm);
        employer.health = worker.health;
        employer.longTermCare = worker.longTermCare;
        break;
      case 'EMPLOYMENT':
        worker.employment = premium(base, rates.employmentWorkerPpm);
        employer.employment = premium(base, rates.employmentEmployerPpm);
        break;
      case 'INDUSTRIAL': {
        const ppm = profile.industrial_rate_ppm;
        if (ppm === null || ppm === undefined || !Number.isInteger(ppm) || ppm < 0 || ppm > 1000000) {
          invalidInput();
        }
        employer.industrial = premium(base, BigInt(ppm));
        break;
      }
      default: invalidInput();
    }
  }
  return { worker, employer, version: rates.version, verified: rates.verified };
}
