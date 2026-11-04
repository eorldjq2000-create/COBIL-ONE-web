'use client';

import React, { useState } from 'react';
import type { ImportShipment, ImportTabKey } from './types';
import ImportDetailHeader from './ImportDetailHeader';
import ImportShipmentTab from './ImportShipmentTab';
import ImportCustomsTab from './ImportCustomsTab';
import ImportCostsAndLandedTab from './ImportCostsAndLandedTab';
import ImportSettlementTab from './ImportSettlementTab';

interface ImportDetailViewProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onBack: () => void;
  onUpdate: (updated: ImportShipment) => void;
}

function getDetailTabLabel(key: ImportTabKey, t: (k: string) => string): string {
  switch (key) {
    case 'shipment': return t('발주 및 선적 서류');
    case 'customs': return t('수입 통관');
    case 'landed': return t('부대비용 및 입고원가');
    case 'settle': return t('외화 결제');
    default: return '';
  }
}

export default function ImportDetailView({
  t,
  shipment,
  onBack,
  onUpdate,
}: ImportDetailViewProps) {
  const [activeTab, setActiveTab] = useState<ImportTabKey>('shipment');

  return (
    <div className="space-y-4">
      <ImportDetailHeader t={t} shipment={shipment} onBack={onBack} />

      <div className="border-b border-gray-200">
        <nav className="flex space-x-2">
          {(['shipment', 'customs', 'landed', 'settle'] as const).map((tabKey) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`min-h-[44px] px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  active
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {getDetailTabLabel(tabKey, t)}
              </button>
            );
          })}
        </nav>
      </div>

      <div>
        {activeTab === 'shipment' && (
          <ImportShipmentTab t={t} shipment={shipment} onUpdate={onUpdate} />
        )}
        {activeTab === 'customs' && (
          <ImportCustomsTab t={t} shipment={shipment} onUpdate={onUpdate} />
        )}
        {activeTab === 'landed' && (
          <ImportCostsAndLandedTab t={t} shipment={shipment} onUpdate={onUpdate} />
        )}
        {activeTab === 'settle' && (
          <ImportSettlementTab t={t} shipment={shipment} onUpdate={onUpdate} />
        )}
      </div>
    </div>
  );
}
