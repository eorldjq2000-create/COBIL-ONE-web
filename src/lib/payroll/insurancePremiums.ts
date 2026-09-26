import { getStatutoryRates } from './statutoryRates';

export interface PayrollInsuranceSettings {
  nationalPension?: number | null;
  healthInsurance?: number | null;
  longTermCare?: number | null;
  employmentInsurance?: number | null;
  [key: string]: any;
}

export interface ComputeStatutoryInsuranceParams {
  insurableBase: number;
  payDate?: Date | string | null;
  settings?: PayrollInsuranceSettings | null;
  applyPensionFloor?: boolean;
}

export interface StatutoryInsuranceResult {
  pension: number;
  health: number;
  longTermCare: number;
  employmentWorker: number;
}

/**
 * settingValue 가 undefined·null 이면 statutoryRate*100, 그 밖(0 포함)은 settingValue 그대로 반환
 */
export function resolveRatePercent(
  settingValue: number | null | undefined,
  statutoryRate: number
): number {
  if (settingValue === undefined || settingValue === null) {
    return statutoryRate * 100;
  }
  return settingValue;
}

/**
 * 4대보험 법정 근로자 부담금 계산 단일화 함수
 * - pension: min(pensionCap, max(pensionFloor, insurableBase)) × 연금요율 → 10원 미만 절사
 * - health: insurableBase × 건강요율 → 10원 미만 절사
 * - longTermCare: health × 장기요양요율 → 10원 미만 절사
 * - employmentWorker: insurableBase × 고용요율 → 10원 미만 절사
 * - 10원 미만 절사와 toFixed(6) 보정(3.595% 등 5자리 요율 부동소수점 오차 방지)
 * - insurableBase ≤ 0 이면 전부 0
 */
export function computeStatutoryInsurance({
  insurableBase,
  payDate,
  settings,
  applyPensionFloor = false,
}: ComputeStatutoryInsuranceParams): StatutoryInsuranceResult {
  if (insurableBase <= 0) {
    return {
      pension: 0,
      health: 0,
      longTermCare: 0,
      employmentWorker: 0,
    };
  }

  const rates = getStatutoryRates(payDate);

  const pensionRatePercent = resolveRatePercent(
    settings?.nationalPension,
    rates.pensionRate
  );
  const healthRatePercent = resolveRatePercent(
    settings?.healthInsurance,
    rates.healthRate
  );
  const longTermCareRatePercent = resolveRatePercent(
    settings?.longTermCare,
    rates.longTermCareRate
  );
  const employmentRatePercent = resolveRatePercent(
    settings?.employmentInsurance,
    rates.employmentRate
  );

  // 1. 국민연금: 상한 적용 (applyPensionFloor가 true일 때만 하한 적용)
  // 하한은 국민연금 가입자의 월 기준소득에만 적용되는데, 알바 기간 합계·저소득 명세에 강제하면 받은 돈보다 큰 금액에 연금이 붙는다.
  const pensionSalary = applyPensionFloor
    ? Math.min(rates.pensionCap, Math.max(rates.pensionFloor, insurableBase))
    : Math.min(rates.pensionCap, insurableBase);
  const pension =
    Math.floor(
      Number((pensionSalary * (pensionRatePercent / 100)).toFixed(6)) / 10
    ) * 10;

  // 2. 건강보험: 10원 미만 절사
  const health =
    Math.floor(
      Number((insurableBase * (healthRatePercent / 100)).toFixed(6)) / 10
    ) * 10;

  // 3. 장기요양보험료: 건강보험료 산출액 기준 10원 미만 절사
  const longTermCare =
    Math.floor(
      Number((health * (longTermCareRatePercent / 100)).toFixed(6)) / 10
    ) * 10;

  // 4. 고용보험(근로자): 10원 미만 절사
  const employmentWorker =
    Math.floor(
      Number((insurableBase * (employmentRatePercent / 100)).toFixed(6)) / 10
    ) * 10;

  return {
    pension,
    health,
    longTermCare,
    employmentWorker,
  };
}
