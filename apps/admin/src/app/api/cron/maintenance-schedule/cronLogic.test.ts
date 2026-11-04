import { describe, it, expect } from 'vitest';
import { processMaintenanceSchedules } from './cronLogic';
import { MaintenanceConfig } from '../../admin/system/scheduleValidation';

describe('cronLogic: processMaintenanceSchedules', () => {
  const baseConfig: MaintenanceConfig = {
    is_active: false,
    message: '',
    schedules: [
      {
        id: 'sched_1',
        starts_at: '2026-11-05T02:00:00.000Z',
        ends_at: '2026-11-05T04:00:00.000Z',
        message: '서버 정기 점검 02:00~04:00',
        notice_hours_before: 24,
        status: 'SCHEDULED',
      },
    ],
  };

  it('1. Before scheduled window, config remains unchanged', () => {
    const now = new Date('2026-11-05T01:59:59.000Z');
    const res = processMaintenanceSchedules(baseConfig, now);
    expect(res.changed).toBe(false);
    expect(res.updatedConfig.is_active).toBe(false);
    expect(res.updatedConfig.schedules?.[0].status).toBe('SCHEDULED');
  });

  it('2. Exactly at starts_at boundary, enters window and activates maintenance', () => {
    const now = new Date('2026-11-05T02:00:00.000Z');
    const res = processMaintenanceSchedules(baseConfig, now);
    expect(res.changed).toBe(true);
    expect(res.updatedConfig.is_active).toBe(true);
    expect(res.updatedConfig.active_schedule_id).toBe('sched_1');
    expect(res.updatedConfig.message).toBe('서버 정기 점검 02:00~04:00');
    expect(res.updatedConfig.schedules?.[0].status).toBe('ACTIVE');
  });

  it('3. Inside window, cron is idempotent (second run does not change state)', () => {
    const now = new Date('2026-11-05T02:30:00.000Z');
    const firstRun = processMaintenanceSchedules(baseConfig, now);
    expect(firstRun.changed).toBe(true);
    expect(firstRun.updatedConfig.is_active).toBe(true);

    const secondRun = processMaintenanceSchedules(firstRun.updatedConfig, now);
    expect(secondRun.changed).toBe(false);
    expect(secondRun.updatedConfig.is_active).toBe(true);
    expect(secondRun.updatedConfig.schedules?.[0].status).toBe('ACTIVE');
  });

  it('4. Exactly at ends_at boundary, leaves window and deactivates maintenance', () => {
    const activeConfig: MaintenanceConfig = {
      is_active: true,
      active_schedule_id: 'sched_1',
      message: '서버 정기 점검 02:00~04:00',
      schedules: [
        {
          id: 'sched_1',
          starts_at: '2026-11-05T02:00:00.000Z',
          ends_at: '2026-11-05T04:00:00.000Z',
          message: '서버 정기 점검 02:00~04:00',
          notice_hours_before: 24,
          status: 'ACTIVE',
        },
      ],
    };

    const now = new Date('2026-11-05T04:00:00.000Z');
    const res = processMaintenanceSchedules(activeConfig, now);
    expect(res.changed).toBe(true);
    expect(res.updatedConfig.is_active).toBe(false);
    expect(res.updatedConfig.active_schedule_id).toBeNull();
    expect(res.updatedConfig.schedules?.[0].status).toBe('DONE');

    // Idempotent completion check
    const secondRes = processMaintenanceSchedules(res.updatedConfig, now);
    expect(secondRes.changed).toBe(false);
    expect(secondRes.updatedConfig.is_active).toBe(false);
  });

  it('5. Respects manual emergency maintenance outside scheduled windows', () => {
    const manualConfig: MaintenanceConfig = {
      is_active: true,
      active_schedule_id: null, // Manually toggled by admin
      manual_override: true,
      schedules: [
        {
          id: 'sched_future',
          starts_at: '2026-11-06T02:00:00.000Z',
          ends_at: '2026-11-06T04:00:00.000Z',
          message: '미래 점검',
          notice_hours_before: 24,
          status: 'SCHEDULED',
        },
      ],
    };

    const now = new Date('2026-11-05T12:00:00.000Z');
    const res = processMaintenanceSchedules(manualConfig, now);
    expect(res.changed).toBe(false);
    expect(res.updatedConfig.is_active).toBe(true);
    expect(res.updatedConfig.active_schedule_id).toBeNull();
  });

  it('6. Respects manual override when admin suppresses maintenance during scheduled window', () => {
    const suppressedConfig: MaintenanceConfig = {
      is_active: false,
      active_schedule_id: null,
      manual_override: true, // Admin explicitly forced maintenance off
      schedules: [
        {
          id: 'sched_1',
          starts_at: '2026-11-05T02:00:00.000Z',
          ends_at: '2026-11-05T04:00:00.000Z',
          message: '점검',
          notice_hours_before: 24,
          status: 'SCHEDULED',
        },
      ],
    };

    const now = new Date('2026-11-05T02:30:00.000Z');
    const res = processMaintenanceSchedules(suppressedConfig, now);
    expect(res.changed).toBe(true);
    expect(res.updatedConfig.is_active).toBe(false);
    expect(res.updatedConfig.schedules?.[0].status).toBe('ACTIVE');
    expect(res.actionsTaken).toContain('MANUAL_OVERRIDE_SUPPRESSED: sched_1');
  });

  it('7. Handles missed/expired scheduled window by marking DONE without toggling is_active', () => {
    const now = new Date('2026-11-05T05:00:00.000Z');
    const res = processMaintenanceSchedules(baseConfig, now);
    expect(res.changed).toBe(true);
    expect(res.updatedConfig.is_active).toBe(false);
    expect(res.updatedConfig.schedules?.[0].status).toBe('DONE');
  });

  it('8. Ignores CANCELLED schedules completely', () => {
    const cancelledConfig: MaintenanceConfig = {
      is_active: false,
      schedules: [
        {
          id: 'sched_c',
          starts_at: '2026-11-05T02:00:00.000Z',
          ends_at: '2026-11-05T04:00:00.000Z',
          message: '취소됨',
          notice_hours_before: 24,
          status: 'CANCELLED',
        },
      ],
    };
    const now = new Date('2026-11-05T02:30:00.000Z');
    const res = processMaintenanceSchedules(cancelledConfig, now);
    expect(res.changed).toBe(false);
    expect(res.updatedConfig.is_active).toBe(false);
  });
});
