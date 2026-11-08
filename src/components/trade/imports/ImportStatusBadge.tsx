import React from 'react';
import type { ImportShipmentStatus } from './types';

export const importStatuses: Record<ImportShipmentStatus, string> = {
  PLANNED: '선적 예정', SHIPPED: '선적완료', CUSTOMS_CLEARED: '통관완료', RECEIVED: '입고완료', SETTLED: '정산마감',
};
export function importStatusLabel(status: ImportShipmentStatus, t: (key: string) => string): string {
  const labels = new Map([
    ['PLANNED', t('선적 예정')], ['SHIPPED', t('선적완료')],
    ['CUSTOMS_CLEARED', t('통관완료')], ['RECEIVED', t('입고완료')], ['SETTLED', t('정산마감')],
  ]);
  return labels.get(status) ?? t('상태 확인 필요');
}
export default function ImportStatusBadge({ status, t }: { status: ImportShipmentStatus; t: (key: string) => string }) {
  return <span className="px-2 py-1 bg-blue-50 text-blue-800 rounded text-xs">{importStatusLabel(status, t)}</span>;
}
