/**
 * COBIL-ONE Preventive Maintenance (PM) Engine
 * 설비 예방점검 주기 D-Day 판정 및 고장 수리 다운타임 집계 엔진
 */

import {
  EquipmentPmMetadata,
  PmEvaluationResult,
  PmStatus,
  MaintenanceLogEntry
} from '@/types/preventiveMaintenance';
import { toKstDateString } from '../kst';

/**
 * 1. 설비별 다음 예방점검일(Next PM) 도래 여부 및 D-Day 판정
 */
export function evaluateEquipmentPmStatus(
  equipment: EquipmentPmMetadata,
  currentDateStr = toKstDateString()
): PmEvaluationResult {
  const {
    equipment_id,
    equipment_name,
    pm_interval_type,
    next_pm_date,
    next_pm_shots,
    current_shots = 0,
  } = equipment;

  const todayTime = new Date(currentDateStr).getTime();
  const nextPmTime = new Date(next_pm_date).getTime();
  const diffDays = Math.ceil((nextPmTime - todayTime) / (1000 * 60 * 60 * 24));

  let status: PmStatus = 'NORMAL';
  let message = `${equipment_name}: 점검 주기 정상 (다음 점검까지 ${diffDays}일 남음)`;
  let is_overdue = false;

  // 일자 기준(DAYS) 판정
  if (diffDays < 0) {
    status = 'OVERDUE';
    is_overdue = true;
    message = `${equipment_name}: 예방점검 기한이 ${Math.abs(diffDays)}일 초과되었습니다. 즉시 점검이 필요합니다.`;
  } else if (diffDays <= 7) {
    status = 'UPCOMING';
    message = `${equipment_name}: 정기 점검 예정일이 ${diffDays}일 남았습니다.`;
  }

  // 샷 수 기준(SHOTS) 추가 판정
  let shots_remaining: number | undefined = undefined;
  if (pm_interval_type === 'SHOTS' && next_pm_shots !== undefined) {
    shots_remaining = next_pm_shots - current_shots;
    if (shots_remaining <= 0) {
      status = 'OVERDUE';
      is_overdue = true;
      message = `${equipment_name}: 목표 샷 수(${next_pm_shots.toLocaleString()}) 도달로 점검이 필요합니다. (현재: ${current_shots.toLocaleString()})`;
    } else if (shots_remaining <= 1000) {
      if (status !== 'OVERDUE') status = 'UPCOMING';
      message = `${equipment_name}: 목표 샷 수까지 ${shots_remaining.toLocaleString()}샷 남았습니다.`;
    }
  }

  return {
    equipment_id,
    status,
    days_remaining: diffDays,
    shots_remaining,
    is_overdue,
    message,
  };
}

/**
 * 2. 점검 완료 후 다음 PM 일자/샷 수 자동 계산
 */
export function calculateNextPmSchedule(
  performedDate: string,
  intervalType: 'DAYS' | 'SHOTS' | 'HOURS',
  intervalValue: number,
  currentShots = 0
): { next_pm_date: string; next_pm_shots?: number } {
  const d = new Date(performedDate);
  
  if (intervalType === 'DAYS') {
    d.setDate(d.getDate() + intervalValue);
  } else {
    // 기본 90일 후
    d.setDate(d.getDate() + 90);
  }

  const next_pm_date = d.toISOString().slice(0, 10);
  const next_pm_shots = intervalType === 'SHOTS' ? currentShots + intervalValue : undefined;

  return {
    next_pm_date,
    next_pm_shots,
  };
}

/**
 * 3. 설비 수리일지 기반 총 다운타임(분) 및 수리비용 집계
 */
export function aggregateMaintenanceMetrics(logs: MaintenanceLogEntry[]): {
  totalDowntimeMinutes: number;
  totalMaintenanceCost: number;
  breakdownCount: number;
} {
  return logs.reduce(
    (acc, log) => {
      acc.totalDowntimeMinutes += Number(log.downtime_minutes || 0);
      acc.totalMaintenanceCost += Number(log.cost || 0);
      if (log.type === 'BREAKDOWN') {
        acc.breakdownCount += 1;
      }
      return acc;
    },
    { totalDowntimeMinutes: 0, totalMaintenanceCost: 0, breakdownCount: 0 }
  );
}
