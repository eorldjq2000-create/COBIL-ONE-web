import type { QmsCoaData } from '@/hooks/qms/useQmsCoa';

export const HEADER_CLASS = [
  'flex flex-col sm:flex-row sm:items-center justify-between gap-4',
  'bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm',
].join(' ');

export const SEARCH_INPUT_CLASS = [
  'pl-9 pr-4 py-2 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200',
  'dark:border-neutral-700 rounded-xl text-xs text-gray-900 dark:text-white focus:outline-hidden',
].join(' ');

export function buildCoaDataFromOrder(order: any): QmsCoaData {
  return {
    coa_number: `COA-${order.id?.slice(0, 8) || '0000'}`,
    inspection_id: order.id,
    inspection_number: order.order_number || order.id,
    item_code: order.bom_id || '',
    item_name: order.bom_name || '완제품',
    lot_number: order.lot_number || order.order_number || '-',
    customer_name: order.customer_name || '고객사',
    test_items: order.test_items || [],
    final_judgment: order.qc_status || 'PASS',
    issued_by_name: order.last_qc_by || '품질관리팀',
    issued_at: order.last_qc_at || new Date().toISOString(),
  };
}
