import type { SubcontractOrderStatus } from '@/lib/production/subcontract/types';

export function formatKrw(amount: number | undefined | null): string {
  const val = typeof amount === 'number' && Number.isFinite(amount) ? Math.floor(amount) : 0;
  return `${new Intl.NumberFormat('ko-KR').format(val)} 원`;
}

export function formatNumber(num: number | undefined | null): string {
  const val = typeof num === 'number' && Number.isFinite(num) ? num : 0;
  return new Intl.NumberFormat('ko-KR').format(val);
}

export function getStatusBadgeClass(status: SubcontractOrderStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    case 'ISSUED':
      return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
    case 'PARTIAL_RECEIVED':
      return 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
    case 'RECEIVED':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
    case 'SETTLED':
      return 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300';
    case 'CANCELLED':
      return 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300';
    default:
      return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
  }
}
