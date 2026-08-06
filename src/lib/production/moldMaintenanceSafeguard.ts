/**
 * COBIL-ONE MES - Mold Equipment Maintenance Safeguard Engine
 * Evaluates mold equipment wear percentage and triggers maintenance alerts / work order recommendations.
 */

export type MoldSafeguardActionType = 'NORMAL' | 'MAINTENANCE_REQUIRED' | 'CRITICAL_REPLACE';

export interface MoldSafeguardInput {
  equipmentId: string;
  equipmentName: string;
  currentShots: number;
  maxShots: number;
}

export interface MoldSafeguardResult {
  equipmentId: string;
  equipmentName: string;
  wearPercent: number;
  actionType: MoldSafeguardActionType;
  badgeColor: 'emerald' | 'amber' | 'rose';
  title: string;
  guideline: string;
  isWorkOrderRecommended: boolean;
  timestamp: string;
}

export function evaluateMoldMaintenanceSafeguard(input: MoldSafeguardInput): MoldSafeguardResult {
  const { equipmentId, equipmentName, currentShots, maxShots } = input;
  const wearPercent = Math.min(100, Math.round((currentShots / maxShots) * 100));
  const timestamp = new Date().toISOString();

  if (wearPercent >= 100) {
    return {
      equipmentId,
      equipmentName,
      wearPercent,
      actionType: 'CRITICAL_REPLACE',
      badgeColor: 'rose',
      title: `🚨 [설비 예지보전 한계] ${equipmentName} (${equipmentId}) 교체 필수`,
      guideline: `현재 타발수(${currentShots.toLocaleString()}회)가 보증 한도(${maxShots.toLocaleString()}회)에 도달했습니다. 금형 파손 방지를 위해 즉시 가동을 정지하고 교체 작업지시서를 발행하십시오.`,
      isWorkOrderRecommended: true,
      timestamp,
    };
  }

  if (wearPercent >= 90) {
    return {
      equipmentId,
      equipmentName,
      wearPercent,
      actionType: 'MAINTENANCE_REQUIRED',
      badgeColor: 'amber',
      title: `⚠️ [설비 예비 정비 경보] ${equipmentName} (${equipmentId}) 정비 필요 (${wearPercent}%)`,
      guideline: `마모율이 90% 이상(${currentShots.toLocaleString()}/${maxShots.toLocaleString()}회)에 도달했습니다. 예방 정비 작업지시서 발행을 권장합니다.`,
      isWorkOrderRecommended: true,
      timestamp,
    };
  }

  return {
    equipmentId,
    equipmentName,
    wearPercent,
    actionType: 'NORMAL',
    badgeColor: 'emerald',
    title: `✅ [설비 정상 가동] ${equipmentName} (${wearPercent}%)`,
    guideline: `적정 마모율 범위 내에서 안정적으로 가동 중입니다.`,
    isWorkOrderRecommended: false,
    timestamp,
  };
}
