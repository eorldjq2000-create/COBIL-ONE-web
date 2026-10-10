export const USAGE_MONTH_WINDOW = 12;

const MONTH_ID_REGEX = /^20[0-9]{2}(0[1-9]|1[0-2])$/;

export function isMonthId(s: unknown): s is string {
  return typeof s === 'string' && MONTH_ID_REGEX.test(s);
}

export function shiftMonthId(m: string, delta: number): string {
  if (!isMonthId(m)) {
    throw new Error('INVALID_MONTH');
  }
  const y = parseInt(m.slice(0, 4), 10);
  const mm = parseInt(m.slice(4, 6), 10);
  const totalMonths = y * 12 + (mm - 1) + Math.trunc(delta);
  const targetY = Math.floor(totalMonths / 12);
  const targetMm = ((totalMonths % 12) + 12) % 12 + 1;
  return `${targetY}${String(targetMm).padStart(2, '0')}`;
}

export function monthWindow(current: string): string[] {
  if (!isMonthId(current)) {
    throw new Error('INVALID_MONTH');
  }
  const result: string[] = [];
  for (let i = 0; i < USAGE_MONTH_WINDOW; i += 1) {
    result.push(shiftMonthId(current, -i));
  }
  return result;
}

export function inWindow(month: string, current: string): boolean {
  if (!isMonthId(month) || !isMonthId(current)) {
    return false;
  }
  return monthWindow(current).includes(month);
}
