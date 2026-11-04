export type MaintenanceStatus = 'SCHEDULED' | 'ACTIVE' | 'DONE' | 'CANCELLED';

export interface MaintenanceSchedule {
  id: string;
  starts_at: string;
  ends_at: string;
  message: string;
  notice_hours_before: number;
  status: MaintenanceStatus;
  created_at?: string;
  updated_at?: string;
}

export interface MaintenanceConfig {
  is_active: boolean;
  message?: string;
  schedules?: MaintenanceSchedule[];
  active_schedule_id?: string | null;
  manual_override?: boolean;
  updated_at?: any;
}

export function parseValidDate(val: unknown): Date | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface WindowValidationResult {
  valid: boolean;
  error?: string;
  startMs?: number;
  endMs?: number;
}

export function validateScheduleWindow(
  starts_at: unknown,
  ends_at: unknown,
  notice_hours_before?: unknown
): WindowValidationResult {
  const startDate = parseValidDate(starts_at);
  const endDate = parseValidDate(ends_at);

  if (!startDate || !endDate) {
    return { valid: false, error: 'INVALID_TIMESTAMP' };
  }

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();

  if (startMs >= endMs) {
    return { valid: false, error: 'INVALID_WINDOW_START_GE_END' };
  }

  if (notice_hours_before !== undefined) {
    if (
      typeof notice_hours_before !== 'number' ||
      Number.isNaN(notice_hours_before) ||
      notice_hours_before < 0
    ) {
      return { valid: false, error: 'INVALID_NOTICE_HOURS' };
    }
  }

  return { valid: true, startMs, endMs };
}

export interface OverlapCheckResult {
  overlaps: boolean;
  conflictingSchedule?: MaintenanceSchedule;
}

export function checkScheduleOverlap(
  candidate: { starts_at: string; ends_at: string; id?: string },
  existingSchedules: MaintenanceSchedule[] = []
): OverlapCheckResult {
  const candWindow = validateScheduleWindow(candidate.starts_at, candidate.ends_at);
  if (!candWindow.valid || candWindow.startMs === undefined || candWindow.endMs === undefined) {
    return { overlaps: false };
  }

  for (const existing of existingSchedules) {
    if (candidate.id && existing.id === candidate.id) continue;
    if (existing.status !== 'SCHEDULED' && existing.status !== 'ACTIVE') continue;

    const existWindow = validateScheduleWindow(existing.starts_at, existing.ends_at);
    if (!existWindow.valid || existWindow.startMs === undefined || existWindow.endMs === undefined) {
      continue;
    }

    if (candWindow.startMs < existWindow.endMs && candWindow.endMs > existWindow.startMs) {
      return { overlaps: true, conflictingSchedule: existing };
    }
  }

  return { overlaps: false };
}
