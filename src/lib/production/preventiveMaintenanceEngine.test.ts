import { describe, it, expect } from 'vitest';
import {
  evaluateEquipmentPmStatus,
  calculateNextPmSchedule,
  aggregateMaintenanceMetrics
} from './preventiveMaintenanceEngine';
import { EquipmentPmMetadata } from '@/types/preventiveMaintenance';

describe('preventiveMaintenanceEngine - Equipment PM & Maintenance Logs', () => {
  it('정상 주기: 점검 예정일까지 30일 남았을 때 NORMAL 판정', () => {
    const equip: EquipmentPmMetadata = {
      equipment_id: 'EQ-01',
      equipment_name: 'CNC 머시닝센터 #1',
      pm_interval_type: 'DAYS',
      pm_interval_value: 90,
      last_maintenance_date: '2026-07-01',
      next_pm_date: '2026-09-30',
    };

    const result = evaluateEquipmentPmStatus(equip, '2026-08-31');
    expect(result.status).toBe('NORMAL');
    expect(result.days_remaining).toBe(30);
    expect(result.is_overdue).toBe(false);
  });

  it('임박 알림: 점검 예정일까지 5일 남았을 때 UPCOMING 판정', () => {
    const equip: EquipmentPmMetadata = {
      equipment_id: 'EQ-01',
      equipment_name: 'CNC 머시닝센터 #1',
      pm_interval_type: 'DAYS',
      pm_interval_value: 90,
      last_maintenance_date: '2026-06-01',
      next_pm_date: '2026-09-05',
    };

    const result = evaluateEquipmentPmStatus(equip, '2026-08-31');
    expect(result.status).toBe('UPCOMING');
    expect(result.days_remaining).toBe(5);
    expect(result.is_overdue).toBe(false);
  });

  it('기한 초과: 점검 예정일이 3일 지났을 때 OVERDUE 판정', () => {
    const equip: EquipmentPmMetadata = {
      equipment_id: 'EQ-02',
      equipment_name: '사출성형기 #2',
      pm_interval_type: 'DAYS',
      pm_interval_value: 60,
      last_maintenance_date: '2026-06-25',
      next_pm_date: '2026-08-25',
    };

    const result = evaluateEquipmentPmStatus(equip, '2026-08-28');
    expect(result.status).toBe('OVERDUE');
    expect(result.days_remaining).toBe(-3);
    expect(result.is_overdue).toBe(true);
  });

  it('다음 PM 스케줄 계산: 2026-08-31 점검 완료 후 90일 주기 -> 2026-11-29 자동 예약', () => {
    const next = calculateNextPmSchedule('2026-08-31', 'DAYS', 90);
    expect(next.next_pm_date).toBe('2026-11-29');
  });

  it('수리일지 집계: 다운타임 및 수리비용 합산', () => {
    const metrics = aggregateMaintenanceMetrics([
      { equipment_id: 'EQ-01', equipment_name: 'CNC', type: 'PREVENTIVE', performed_date: '2026-08-01', technician_name: '김기술', cost: 150000, downtime_minutes: 60, parts_replaced: ['오일필터'], description: '정기교체' },
      { equipment_id: 'EQ-01', equipment_name: 'CNC', type: 'BREAKDOWN', performed_date: '2026-08-15', technician_name: '이수리', cost: 450000, downtime_minutes: 180, parts_replaced: ['모터베어링'], description: '돌발고장수리' },
    ]);

    expect(metrics.totalDowntimeMinutes).toBe(240);
    expect(metrics.totalMaintenanceCost).toBe(600000);
    expect(metrics.breakdownCount).toBe(1);
  });
});
