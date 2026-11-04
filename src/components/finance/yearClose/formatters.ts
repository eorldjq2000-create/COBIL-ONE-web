import type { FiscalYearStatus } from './types';

const numberFormatter = new Intl.NumberFormat('ko-KR');

export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return numberFormatter.format(Math.round(value));
}

export function getStatusBadgeVariant(status: FiscalYearStatus): {
  color: string;
  bg: string;
  border: string;
} {
  switch (status) {
    case 'CLOSED':
      return {
        color: 'text-emerald-700 dark:text-emerald-300',
        bg: 'bg-emerald-50 dark:bg-emerald-950/40',
        border: 'border-emerald-200 dark:border-emerald-800',
      };
    case 'CLOSING':
      return {
        color: 'text-amber-700 dark:text-amber-300',
        bg: 'bg-amber-50 dark:bg-amber-950/40',
        border: 'border-amber-200 dark:border-amber-800',
      };
    case 'OPEN':
    default:
      return {
        color: 'text-blue-700 dark:text-blue-300',
        bg: 'bg-blue-50 dark:bg-blue-950/40',
        border: 'border-blue-200 dark:border-blue-800',
      };
  }
}
