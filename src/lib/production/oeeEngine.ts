export interface OeeInput {
  plannedOperatingTimeMinutes: number; // 계획 가동 시간 (분)
  downtimeMinutes: number;              // 비가동/고장 시간 (분)
  idealCycleTimeSeconds: number;        // 이론적 단위당 택트타임 (초)
  totalPiecesProduced: number;          // 총 생산 수량
  goodPiecesProduced: number;           // 양품 생산 수량
}

export interface OeeResult {
  availability: number;  // 시간 가동률 (0.0 ~ 1.0)
  performance: number;   // 성능 가동률 (0.0 ~ 1.0)
  quality: number;       // 양품률 (0.0 ~ 1.0)
  oee: number;           // 종합 설비 효율 (0.0 ~ 1.0)
  oeePercent: number;    // 백분율 (%)
  grade: 'WORLD_CLASS' | 'EXCELLENT' | 'TYPICAL' | 'NEEDS_IMPROVEMENT';
  summary: string;
}

/**
 * ISO 22400 표준 기반 OEE(설비 종합 효율) 산출 엔진
 * OEE = Availability × Performance × Quality
 */
export function calculateOEE(input: OeeInput): OeeResult {
  const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const plannedOperatingTimeMinutes = n(input.plannedOperatingTimeMinutes);
  const downtimeMinutes = n(input.downtimeMinutes);
  const idealCycleTimeSeconds = n(input.idealCycleTimeSeconds);
  const totalPiecesProduced = n(input.totalPiecesProduced);
  const goodPiecesProduced = n(input.goodPiecesProduced);

  // 1. 시간 가동률 (Availability)
  const actualOperatingTimeMinutes = Math.max(0, plannedOperatingTimeMinutes - downtimeMinutes);
  const availability = plannedOperatingTimeMinutes > 0
    ? Math.min(1.0, actualOperatingTimeMinutes / plannedOperatingTimeMinutes)
    : 0;

  // 2. 성능 가동률 (Performance)
  const operatingTimeSeconds = actualOperatingTimeMinutes * 60;
  const idealProductionTimeSeconds = totalPiecesProduced * idealCycleTimeSeconds;
  const performance = operatingTimeSeconds > 0
    ? Math.min(1.0, idealProductionTimeSeconds / operatingTimeSeconds)
    : 0;

  // 3. 양품률 (Quality)
  const quality = totalPiecesProduced > 0
    ? Math.min(1.0, goodPiecesProduced / totalPiecesProduced)
    : 0;

  // 4. 종합 OEE
  const oee = availability * performance * quality;
  const oeePercent = Math.round(oee * 1000) / 10;

  let grade: 'WORLD_CLASS' | 'EXCELLENT' | 'TYPICAL' | 'NEEDS_IMPROVEMENT' = 'TYPICAL';
  let summary = '일반적인 공장 가동 수준입니다.';

  if (oeePercent >= 85) {
    grade = 'WORLD_CLASS';
    summary = '글로벌 최고 수준(World Class OEE 85% 이상)의 고효율 설비 상태입니다.';
  } else if (oeePercent >= 75) {
    grade = 'EXCELLENT';
    summary = '우수한 설비 가동 효율(75% 이상)을 유지하고 있습니다.';
  } else if (oeePercent < 60) {
    grade = 'NEEDS_IMPROVEMENT';
    summary = '비가동 시간 단축 및 불량률 개선이 시급한 요개선 설비입니다.';
  }

  return {
    availability: Math.round(availability * 1000) / 1000,
    performance: Math.round(performance * 1000) / 1000,
    quality: Math.round(quality * 1000) / 1000,
    oee: Math.round(oee * 1000) / 1000,
    oeePercent,
    grade,
    summary,
  };
}
