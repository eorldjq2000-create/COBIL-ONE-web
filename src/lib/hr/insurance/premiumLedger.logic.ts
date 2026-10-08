import { computeStatutoryInsurance } from "@/lib/payroll/insurancePremiums";
import { getStatutoryRates } from "@/lib/payroll/statutoryRates";
import { EMPLOYER_RATES_2026 } from "./employerRates2026";
import type {
  InsurancePremiumLedgerRow,
  WorkerInsuranceShare,
  EmployerInsuranceShare,
} from "./types";

export const EXCLUDED_TAX_TYPES = new Set([
  'FREELANCER_3_3',
  'FOUR_INSURANCES',
  'PART_TIME_EMPLOYMENT',
  'NONE',
  'DAILY_WORKER',
  'FREELANCER',
  'ALBA',
  '3.3%',
]);

export function parseSafeAmount(value: unknown): number {
  if (value === null || value === undefined) return 0;
  let num: number;
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (cleaned === '') return 0;
    num = Number(cleaned);
  } else {
    num = Number(value);
  }
  if (Number.isNaN(num) || num < 0) return 0;
  return Math.floor(num);
}

export interface PayrollDocInput {
  month: string;
  uid: string;
  payroll_id?: string;
  id?: string;
  taxable_income?: unknown;
  insurable_base?: unknown;
  national_pension?: unknown;
  pension?: unknown;
  health_insurance?: unknown;
  health?: unknown;
  long_term_care?: unknown;
  ltc?: unknown;
  employment_insurance?: unknown;
  employment?: unknown;
  is_external?: boolean;
  tax_type?: string;
  work_type?: string;
  branch_uid?: string | null;
  pay_date?: string;
}

export function computeEmployerInsuranceShares(
  insurableBase: number,
  payDate: string
): EmployerInsuranceShare {
  if (insurableBase <= 0) {
    return {
      pension: 0,
      health: 0,
      ltc: 0,
      employment: 0,
      industrial: null,
    };
  }

  const statutory = getStatutoryRates(payDate);
  const { rates } = EMPLOYER_RATES_2026;

  const pensionCap = statutory.pensionCap;
  const pensionFloor = statutory.pensionFloor;
  const pensionSalary = Math.min(pensionCap, Math.max(pensionFloor, insurableBase));
  const pension =
    Math.floor(Number((pensionSalary * (rates.pensionRatePercent / 100)).toFixed(6)) / 10) * 10;

  const health =
    Math.floor(Number((insurableBase * (rates.healthRatePercent / 100)).toFixed(6)) / 10) * 10;

  const ltc =
    Math.floor(Number((health * (rates.longTermCareRatePercent / 100)).toFixed(6)) / 10) * 10;

  const employment =
    Math.floor(Number((insurableBase * (rates.employmentRatePercent / 100)).toFixed(6)) / 10) * 10;

  const industrial =
    rates.industrialRatePercent !== null
      ? Math.floor(
          Number((insurableBase * (rates.industrialRatePercent / 100)).toFixed(6)) / 10
        ) * 10
      : null;

  return { pension, health, ltc, employment, industrial };
}

/**
 * 급여(Payroll) 문서 기반 월별 4대보험료 장부 행(LedgerRow) 생성 순수 함수
 * - is_external === true 또는 알바/프리랜서 세목은 null 반환
 * - 근로자분은 문서 값 그대로, 사업주분은 법정요율 미러 계산
 * - 문서 근로자분 vs 법정 재계산액 차이가 10원 초과 시 'WORKER_AMOUNT_DIFF' 플래그 기록
 */
export function buildPremiumLedgerRow(
  doc: PayrollDocInput
): InsurancePremiumLedgerRow | null {
  if (doc.is_external === true) return null;
  if (doc.tax_type && EXCLUDED_TAX_TYPES.has(doc.tax_type.trim())) return null;

  const insurableBase = parseSafeAmount(doc.insurable_base ?? doc.taxable_income);
  const payrollId = doc.payroll_id ?? doc.id ?? `${doc.month}_${doc.uid}`;
  const payDate = doc.pay_date ?? `${doc.month}-01`;

  const worker: WorkerInsuranceShare = {
    pension: parseSafeAmount(doc.national_pension ?? doc.pension),
    health: parseSafeAmount(doc.health_insurance ?? doc.health),
    ltc: parseSafeAmount(doc.long_term_care ?? doc.ltc),
    employment: parseSafeAmount(doc.employment_insurance ?? doc.employment),
  };

  const employer = computeEmployerInsuranceShares(insurableBase, payDate);

  const recomputedWorker = computeStatutoryInsurance({
    insurableBase,
    payDate,
    applyPensionFloor: true,
  });

  const mismatchFlags: string[] = [];
  const hasDiff =
    Math.abs(worker.pension - recomputedWorker.pension) > 10 ||
    Math.abs(worker.health - recomputedWorker.health) > 10 ||
    Math.abs(worker.ltc - recomputedWorker.longTermCare) > 10 ||
    Math.abs(worker.employment - recomputedWorker.employmentWorker) > 10;

  if (hasDiff) {
    mismatchFlags.push('WORKER_AMOUNT_DIFF');
  }

  return {
    month: doc.month,
    uid: doc.uid,
    payroll_id: payrollId,
    insurable_base: insurableBase,
    worker,
    employer,
    rates_version: EMPLOYER_RATES_2026.version,
    verified: false,
    mismatch_flags: mismatchFlags,
    branch_uid: doc.branch_uid ?? null,
  };
}
