export type PmStatusKey = 'OVERDUE' | 'DUE_SOON' | 'NORMAL' | 'UNSCHEDULED';

export interface PmEvaluationLike {
  status?: string;
  days_remaining?: number;
  shots_remaining?: number;
  is_overdue?: boolean;
  message?: string;
}

export interface EquipmentPmItemLike {
  equipment_id?: string;
  equipment_name?: string;
  scheduled?: boolean;
  last_maintenance_date?: string | null;
  next_pm_date?: string | null;
  evaluation?: PmEvaluationLike | null;
}

export interface EquipmentPmForm {
  equipment_id?: string;
  performed_date?: string;
  technician_name?: string;
  cost?: number | string;
  downtime_minutes?: number | string;
  description?: string;
  interval_type?: 'DAYS' | 'SHOTS' | string;
  interval_value?: number | string;
}

export function statusLabelKey(
  eq?: { scheduled?: boolean; evaluation?: { status?: string } | null } | null
): PmStatusKey {
  if (!eq || eq.scheduled === false || !eq.evaluation) {
    return 'UNSCHEDULED';
  }
  const s = eq.evaluation.status;
  if (s === 'OVERDUE') return 'OVERDUE';
  if (s === 'UPCOMING' || s === 'DUE_SOON') return 'DUE_SOON';
  if (s === 'NORMAL') return 'NORMAL';
  return 'NORMAL';
}

const URGENCY_RANK: Record<PmStatusKey, number> = {
  OVERDUE: 0,
  DUE_SOON: 1,
  NORMAL: 2,
  UNSCHEDULED: 3,
};

export function sortByUrgency<T extends EquipmentPmItemLike>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const keyA = statusLabelKey(a);
    const keyB = statusLabelKey(b);
    const rankDiff = URGENCY_RANK[keyA] - URGENCY_RANK[keyB];
    if (rankDiff !== 0) return rankDiff;

    const daysA = a.evaluation?.days_remaining;
    const daysB = b.evaluation?.days_remaining;
    if (daysA !== undefined && daysB !== undefined) {
      return daysA - daysB;
    }
    return 0;
  });
}

export function validatePmForm(form: EquipmentPmForm, todayKst: string): string[] {
  const errors: string[] = [];

  if (!form.equipment_id || typeof form.equipment_id !== 'string' || !form.equipment_id.trim()) {
    errors.push('INVALID_EQUIPMENT_ID');
  }

  if (!form.performed_date || typeof form.performed_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(form.performed_date)) {
    errors.push('INVALID_PERFORMED_DATE_FORMAT');
  } else {
    const [year, month, day] = form.performed_date.split('-').map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (
      parsedDate.getUTCFullYear() !== year ||
      parsedDate.getUTCMonth() !== month - 1 ||
      parsedDate.getUTCDate() !== day
    ) {
      errors.push('INVALID_PERFORMED_DATE_VALUE');
    } else if (todayKst && form.performed_date > todayKst) {
      errors.push('PERFORMED_DATE_IN_FUTURE');
    }
  }

  const intervalType = form.interval_type || 'DAYS';
  if (intervalType !== 'DAYS' && intervalType !== 'SHOTS') {
    errors.push('INVALID_INTERVAL_TYPE');
  }

  const intVal = Number(form.interval_value);
  if (!Number.isInteger(intVal) || intVal <= 0) {
    errors.push('INVALID_INTERVAL_VALUE');
  } else {
    if (intervalType === 'DAYS' && intVal > 3650) {
      errors.push('INTERVAL_VALUE_EXCEEDED');
    }
    if (intervalType === 'SHOTS' && intVal > 10000000) {
      errors.push('INTERVAL_VALUE_EXCEEDED');
    }
  }

  if (form.cost !== undefined && form.cost !== null && form.cost !== '') {
    const numCost = Number(form.cost);
    if (isNaN(numCost) || !Number.isFinite(numCost) || numCost < 0) {
      errors.push('INVALID_COST');
    }
  }
  if (form.downtime_minutes !== undefined && form.downtime_minutes !== null && form.downtime_minutes !== '') {
    const numDowntime = Number(form.downtime_minutes);
    if (isNaN(numDowntime) || !Number.isFinite(numDowntime) || numDowntime < 0) {
      errors.push('INVALID_DOWNTIME');
    }
  }

  if (form.description !== undefined && form.description !== null && typeof form.description === 'string' && form.description.length > 500) {
    errors.push('DESCRIPTION_TOO_LONG');
  }

  return errors;
}
