import { todayKst } from '@/server/time/kstDate';

export const MINUTE = 60000;
export const DAY = 86400000;

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9999-12-29') return false;
  const timestamp = Date.parse(`${value}T00:00:00+09:00`);
  return Number.isFinite(timestamp) && todayKst(new Date(timestamp)) === value;
}

export function dayStart(value: string): number {
  if (!validDate(value)) throw new Error('INVALID_WORK_DATE');
  return Date.parse(`${value}T00:00:00+09:00`);
}

export function addDays(value: string, days: number): string {
  return todayKst(new Date(dayStart(value) + days * DAY));
}

export function timestamp(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new Error('INVALID_EVENT_TIME');
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error('INVALID_EVENT_TIME');
  return parsed;
}

export function timeMinutes(value: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,6})?)?$/.test(value)) {
    throw new Error('INVALID_SHIFT_TIME');
  }
  const [hours, minutes, seconds = '0'] = value.split(':');
  return Number(hours) * 60 + Number(minutes) + Number(seconds) / 60;
}

export function overlap(start: number, end: number, from: number, to: number): number {
  return Math.max(0, Math.min(end, to) - Math.max(start, from));
}
