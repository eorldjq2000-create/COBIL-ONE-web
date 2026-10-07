import { toKstDateString } from '@/lib/kst';

export interface OeeRecordInput {
  equipment_id?: unknown;
  date?: unknown;
  planned_minutes?: unknown;
  downtime_minutes?: unknown;
  ideal_cycle_seconds?: unknown;
  total_pieces?: unknown;
  good_pieces?: unknown;
}

export type OeeErrorCode =
  | 'INVALID_EQUIPMENT_ID'
  | 'INVALID_DATE'
  | 'DATE_IN_FUTURE'
  | 'INVALID_PLANNED_MINUTES'
  | 'INVALID_DOWNTIME_MINUTES'
  | 'INVALID_IDEAL_CYCLE_SECONDS'
  | 'INVALID_TOTAL_PIECES'
  | 'INVALID_GOOD_PIECES';

function isValidYmd(d: unknown): d is string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

export function validateOeeRecord(input: OeeRecordInput, todayKst?: string): OeeErrorCode[] {
  const errors: OeeErrorCode[] = [];

  if (!input.equipment_id || typeof input.equipment_id !== 'string' || !input.equipment_id.trim()) {
    errors.push('INVALID_EQUIPMENT_ID');
  }

  if (!isValidYmd(input.date)) {
    errors.push('INVALID_DATE');
  } else if (todayKst && input.date > todayKst) {
    errors.push('DATE_IN_FUTURE');
  }

  const isPlannedValid =
    typeof input.planned_minutes === 'number' &&
    Number.isInteger(input.planned_minutes) &&
    input.planned_minutes >= 1 &&
    input.planned_minutes <= 1440;
  if (!isPlannedValid) {
    errors.push('INVALID_PLANNED_MINUTES');
  }

  if (
    typeof input.downtime_minutes !== 'number' ||
    !Number.isInteger(input.downtime_minutes) ||
    input.downtime_minutes < 0 ||
    (isPlannedValid && input.downtime_minutes > (input.planned_minutes as number))
  ) {
    errors.push('INVALID_DOWNTIME_MINUTES');
  }

  if (
    typeof input.ideal_cycle_seconds !== 'number' ||
    !Number.isFinite(input.ideal_cycle_seconds) ||
    input.ideal_cycle_seconds <= 0 ||
    input.ideal_cycle_seconds > 86400
  ) {
    errors.push('INVALID_IDEAL_CYCLE_SECONDS');
  }

  const isTotalValid =
    typeof input.total_pieces === 'number' &&
    Number.isInteger(input.total_pieces) &&
    input.total_pieces >= 0;
  if (!isTotalValid) {
    errors.push('INVALID_TOTAL_PIECES');
  }

  if (
    typeof input.good_pieces !== 'number' ||
    !Number.isInteger(input.good_pieces) ||
    input.good_pieces < 0 ||
    (isTotalValid && input.good_pieces > (input.total_pieces as number))
  ) {
    errors.push('INVALID_GOOD_PIECES');
  }

  return errors;
}

export interface MicroStopLike {
  equipment_id?: string;
  loss_seconds?: number;
  occurred_at?: string | Date | { toDate?: () => Date };
}

export function sumMicroStopMinutes(
  stops: MicroStopLike[],
  equipmentId: string,
  date: string
): number {
  let totalLossSeconds = 0;
  for (const stop of stops) {
    if (stop.equipment_id !== equipmentId) continue;
    if (!stop.occurred_at) continue;

    let dt: Date;
    if (typeof stop.occurred_at === 'string') {
      dt = new Date(stop.occurred_at);
    } else if (typeof (stop.occurred_at as { toDate?: () => Date })?.toDate === 'function') {
      dt = (stop.occurred_at as { toDate: () => Date }).toDate();
    } else if (stop.occurred_at instanceof Date) {
      dt = stop.occurred_at;
    } else {
      continue;
    }

    if (isNaN(dt.getTime())) continue;
    const kstDate = toKstDateString(dt);
    if (kstDate === date) {
      totalLossSeconds += Number(stop.loss_seconds) || 0;
    }
  }

  return Math.round(totalLossSeconds / 60);
}

export interface OeeRecordLike {
  oeePercent?: number;
  oee?: number;
}

export interface OeeAverageResult {
  oeePercent: number;
  grade: 'WORLD_CLASS' | 'EXCELLENT' | 'TYPICAL' | 'NEEDS_IMPROVEMENT';
  count: number;
}

export function averageOee(records: OeeRecordLike[]): OeeAverageResult | null {
  if (!records || records.length === 0) return null;

  let totalPercent = 0;
  for (const r of records) {
    if (typeof r.oeePercent === 'number' && Number.isFinite(r.oeePercent)) {
      totalPercent += r.oeePercent;
    } else if (typeof r.oee === 'number' && Number.isFinite(r.oee)) {
      totalPercent += r.oee * 100;
    }
  }

  const avgPercent = Math.round((totalPercent / records.length) * 10) / 10;
  let grade: 'WORLD_CLASS' | 'EXCELLENT' | 'TYPICAL' | 'NEEDS_IMPROVEMENT' = 'TYPICAL';
  if (avgPercent >= 85) {
    grade = 'WORLD_CLASS';
  } else if (avgPercent >= 75) {
    grade = 'EXCELLENT';
  } else if (avgPercent < 60) {
    grade = 'NEEDS_IMPROVEMENT';
  }

  return {
    oeePercent: avgPercent,
    grade,
    count: records.length,
  };
}
