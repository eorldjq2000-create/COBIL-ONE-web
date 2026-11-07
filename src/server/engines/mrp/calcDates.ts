import { todayKst } from '@/server/time/kstDate';
import { MrpCalculationError } from './types';

export function validateDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01' || value > '9999-12-31') {
    throw new MrpCalculationError('INVALID_DATE');
  }
  const date = new Date(`${value}T00:00:00+09:00`);
  if (!Number.isFinite(date.getTime()) || todayKst(date) !== value) {
    throw new MrpCalculationError('INVALID_DATE');
  }
}

// Calendar-day offset, matching src/lib/mrp/bomExplosionEngine.ts:121.
export function orderDate(date: string, days: number): string {
  validateDate(date);
  if (!Number.isSafeInteger(days) || days < 0 || days > 3652058) {
    throw new MrpCalculationError('INVALID_LEAD_TIME');
  }
  const shifted = new Date(new Date(`${date}T00:00:00+09:00`).getTime() - days * 86400000);
  const result = todayKst(shifted);
  validateDate(result);
  return result;
}
