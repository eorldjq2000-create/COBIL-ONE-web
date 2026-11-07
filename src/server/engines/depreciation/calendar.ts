import { CalculationError } from './calcTypes';

export function monthIndex(month: string): number {
  if (typeof month !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new CalculationError();
  }
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
}

export function monthAt(month: string, offset: number): string {
  const index = monthIndex(month) + offset;
  const year = Math.floor(index / 12);
  if (!Number.isInteger(offset) || year < 1 || year > 9999) throw new CalculationError();
  return `${String(year).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`;
}

export function monthEnd(month: string): string {
  monthIndex(month);
  const year = Number(month.slice(0, 4));
  const ordinal = Number(month.slice(5));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return `${month}-${days[ordinal - 1]}`;
}

export function assertBusinessDate(date: string): void {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new CalculationError();
  }
  const day = Number(date.slice(8));
  if (day < 1 || date > monthEnd(date.slice(0, 7))) throw new CalculationError();
}
