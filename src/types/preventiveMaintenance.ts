/**
 * COBIL-ONE Preventive Maintenance (PM) Domain Types
 * 설비 예방보전 점검 주기 및 수리일지 규격 (Equipments 확장)
 */

export type PmIntervalType = 'DAYS' | 'SHOTS' | 'HOURS';

export type PmStatus = 'NORMAL' | 'UPCOMING' | 'OVERDUE' | 'UNDER_MAINTENANCE';

export interface EquipmentPmMetadata {
  equipment_id: string;
  equipment_name: string;
  pm_interval_type: PmIntervalType;
  pm_interval_value: number; // 예: 90일, 100,000샷, 500시간
  last_maintenance_date: string; // YYYY-MM-DD
  last_maintenance_shots?: number;
  current_shots?: number;
  next_pm_date: string; // YYYY-MM-DD
  next_pm_shots?: number;
}

export interface PmEvaluationResult {
  equipment_id: string;
  status: PmStatus;
  days_remaining: number; // 남은 일수 (음수면 초과)
  shots_remaining?: number; // 남은 샷 수 (음수면 초과)
  is_overdue: boolean;
  message: string;
}

export interface MaintenanceLogEntry {
  id?: string;
  equipment_id: string;
  equipment_name: string;
  type: 'PREVENTIVE' | 'BREAKDOWN' | 'CALIBRATION'; // 정기예방 vs 돌발고장 vs 교정
  performed_date: string;
  technician_name: string;
  cost: number;
  downtime_minutes: number;
  parts_replaced: string[];
  description: string;
}
