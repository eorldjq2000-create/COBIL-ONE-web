import {
  MaintenanceConfig,
  MaintenanceSchedule,
  validateScheduleWindow,
} from '../../admin/system/scheduleValidation';

export interface ProcessSchedulesResult {
  updatedConfig: MaintenanceConfig;
  actionsTaken: string[];
  changed: boolean;
  activatedCount: number;
  completedCount: number;
}

export function processMaintenanceSchedules(
  currentConfig: MaintenanceConfig,
  now: Date = new Date()
): ProcessSchedulesResult {
  const nowMs = now.getTime();
  const schedules: MaintenanceSchedule[] = currentConfig.schedules
    ? currentConfig.schedules.map((s) => ({ ...s }))
    : [];

  let changed = false;
  let isActive = currentConfig.is_active || false;
  let activeScheduleId = currentConfig.active_schedule_id || null;
  let message = currentConfig.message || '';
  const actionsTaken: string[] = [];
  let activatedCount = 0;
  let completedCount = 0;

  for (let i = 0; i < schedules.length; i++) {
    const s = schedules[i];
    if (s.status === 'CANCELLED' || s.status === 'DONE') {
      continue;
    }

    const window = validateScheduleWindow(s.starts_at, s.ends_at);
    if (!window.valid || window.startMs === undefined || window.endMs === undefined) {
      continue;
    }

    if (s.status === 'SCHEDULED') {
      if (nowMs >= window.endMs) {
        // Schedule ended without being activated (missed window)
        s.status = 'DONE';
        s.updated_at = now.toISOString();
        actionsTaken.push(`EXPIRED: ${s.id}`);
        changed = true;
      } else if (nowMs >= window.startMs && nowMs < window.endMs) {
        // Entering scheduled window
        s.status = 'ACTIVE';
        s.updated_at = now.toISOString();
        activatedCount++;
        actionsTaken.push(`ACTIVATED: ${s.id}`);
        changed = true;

        // Respect manual override if admin explicitly suppressed maintenance
        if (currentConfig.manual_override === true && currentConfig.is_active === false) {
          actionsTaken.push(`MANUAL_OVERRIDE_SUPPRESSED: ${s.id}`);
        } else {
          isActive = true;
          activeScheduleId = s.id;
          if (s.message) {
            message = s.message;
          }
        }
      }
    } else if (s.status === 'ACTIVE') {
      if (nowMs >= window.endMs) {
        // Leaving scheduled window
        s.status = 'DONE';
        s.updated_at = now.toISOString();
        completedCount++;
        actionsTaken.push(`COMPLETED: ${s.id}`);
        changed = true;

        if (activeScheduleId === s.id) {
          isActive = false;
          activeScheduleId = null;
        }
      }
    }
  }

  const updatedConfig: MaintenanceConfig = {
    ...currentConfig,
    is_active: isActive,
    active_schedule_id: activeScheduleId,
    message,
    schedules,
    updated_at: changed ? now.toISOString() : currentConfig.updated_at,
  };

  return {
    updatedConfig,
    actionsTaken,
    changed,
    activatedCount,
    completedCount,
  };
}
