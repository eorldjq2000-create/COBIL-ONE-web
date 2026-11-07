import React from 'react';
import type { ImportShipment } from './types';
import ImportStatusBadge from './ImportStatusBadge';

export default function ImportDetailHeader({ t, shipment, onBack }: {
  t: (key: string) => string; shipment: ImportShipment; onBack: () => void;
}) {
  return (
    <div className="p-5 border rounded-lg space-y-3">
      <button type="button" onClick={onBack} className="min-h-[44px] px-3 border rounded">{t('목록으로')}</button>
      <h1 className="text-xl font-bold">{shipment.document_no}</h1>
      <p>{shipment.supplier_name || t('거래처명 확인 필요')}</p>
      <ImportStatusBadge status={shipment.status} t={t} />
    </div>
  );
}
