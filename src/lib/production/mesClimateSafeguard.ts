/**
 * COBIL-ONE MES - Smart Factory Climate Safeguard Engine
 * Evaluates factory environment (temp, humidity, air quality) and issues production line safeguards.
 */

export type ProcessActionType = 'NORMAL' | 'PAUSE_RECOMMENDED' | 'CRITICAL_PAUSE';

export interface ClimateSafeguardInput {
  processName: string; // 예: '반도체 클린룸 공정', '화학 약품 합성 공정', '식품 포장 공정'
  tempCelsius: number;
  humidityPct: number;
  pm10: number; // 미세먼지 µg/m³
}

export interface ClimateSafeguardResult {
  processName: string;
  actionType: ProcessActionType;
  badgeColor: 'emerald' | 'amber' | 'rose';
  title: string;
  guideline: string;
  triggerHvacControl: boolean;
  timestamp: string;
}

export function evaluateMesClimateSafeguard(input: ClimateSafeguardInput): ClimateSafeguardResult {
  const { processName, tempCelsius, humidityPct, pm10 } = input;
  const timestamp = new Date().toISOString();

  // 고습도/고온 또는 초미세먼지 극심 조건 판별
  if (tempCelsius >= 35 || humidityPct >= 85 || pm10 >= 150) {
    return {
      processName,
      actionType: 'CRITICAL_PAUSE',
      badgeColor: 'rose',
      title: '🚨 [MES 공정 긴급 중단 권고] 기상/환경 극심 경보',
      guideline: `현재 공장 환경(온도 ${tempCelsius}°C, 습도 ${humidityPct}%, 미세먼지 ${pm10}µg/m³)이 공정 허용 한계를 초과했습니다. 공정 일시 중지 및 환기/공조기를 가동하십시오.`,
      triggerHvacControl: true,
      timestamp,
    };
  }

  if (tempCelsius >= 30 || humidityPct >= 70 || pm10 >= 80) {
    return {
      processName,
      actionType: 'PAUSE_RECOMMENDED',
      badgeColor: 'amber',
      title: '⚠️ [MES 환경 주의 알림] 공조기 자동 제어 작동',
      guideline: `현재 온도(${tempCelsius}°C) 및 습도(${humidityPct}%)가 주의 수준입니다. 정밀 부품 불량 방지를 위해 항온항습 설비를 강화하십시오.`,
      triggerHvacControl: true,
      timestamp,
    };
  }

  return {
    processName,
    actionType: 'NORMAL',
    badgeColor: 'emerald',
    title: '✅ [MES 정상 작동] 스마트 팩토리 적정 환경 유지 중',
    guideline: `온도 ${tempCelsius}°C, 습도 ${humidityPct}% 로 공정 최적 환경 조건을 유지하고 있습니다.`,
    triggerHvacControl: false,
    timestamp,
  };
}
