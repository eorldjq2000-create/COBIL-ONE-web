'use client';

import React from 'react';
import type { ImportShipment } from './types';
import ImportStatusBadge from './ImportStatusBadge';

interface ImportDetailHeaderProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onBack: () => void;
}

export default function ImportDetailHeader({
  t,
  shipment,
  onBack,
}: ImportDetailHeaderProps) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            title={t('목록으로')}
          >
            ←
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-gray-900">{shipment.shipment_no}</h1>
              <ImportStatusBadge status={shipment.status} t={t} />
            </div>
            <p className="text-sm text-gray-600 font-medium">{shipment.supplier_name}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600">
          <div className="bg-gray-50 px-3 py-1.5 rounded border border-gray-200">
            <span className="text-gray-400 mr-1">{t('통화')}</span>
            <span className="font-semibold text-gray-800">{shipment.currency}</span>
          </div>
          <div className="bg-gray-50 px-3 py-1.5 rounded border border-gray-200">
            <span className="text-gray-400 mr-1">{t('발주환율')}</span>
            <span className="font-semibold text-gray-800">{shipment.fx_rate_at_po} 원</span>
          </div>
          <div className="bg-gray-50 px-3 py-1.5 rounded border border-gray-200">
            <span className="text-gray-400 mr-1">{t('도착예정일')}</span>
            <span className="font-semibold text-gray-800">{shipment.eta || '-'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
