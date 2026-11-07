import React from 'react';
import type { ImportShipmentStatus } from './types';

export const importStatuses: Record<ImportShipmentStatus, string> = {
  PLANNED: '선적 예정', SHIPPED: '선적완료', CUSTOMS_CLEARED: '통관완료', RECEIVED: '입고완료', SETTLED: '정산마감',
};
export default function ImportStatusBadge({ status, t }: { status: ImportShipmentStatus; t: (key: string) => string }) {
  return <span className="px-2 py-1 bg-blue-50 text-blue-800 rounded text-xs">{t(importStatuses[status])}</span>;
}
