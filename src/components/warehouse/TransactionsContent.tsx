'use client';

import { useState, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { ItemRow, LocationRow } from '@/hooks/warehouse/v2Types';
import { WarehousePending } from './WarehouseDataState';
import StockMovementsPanel from './StockMovementsPanel';
import StockMovementForm from './StockMovementForm';

function TransactionsInner() {
  const { t } = useLanguage();
  const [formMode, setFormMode] = useState<'RECEIPT' | 'ISSUE' | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const items = useWarehouseRows<ItemRow>('items', 'item');
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location');

  const handleSuccess = useCallback(() => {
    setRefreshKey((k) => k + 1);
    setFormMode(null);
  }, []);

  return (
    <main className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('입출고 관리')}</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFormMode('RECEIPT')}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors"
          >
            {t('입고 등록')}
          </button>
          <button
            type="button"
            onClick={() => setFormMode('ISSUE')}
            className="px-4 py-2 bg-rose-600 text-white rounded-lg text-sm font-semibold hover:bg-rose-700 transition-colors"
          >
            {t('출고 등록')}
          </button>
        </div>
      </div>

      <WarehousePending label={t('엑셀 붙여넣기·오프라인 동기화는 준비 중입니다.')} />

      {formMode && (
        <StockMovementForm
          mode={formMode}
          items={items.data ?? []}
          locations={locations.data ?? []}
          onSuccess={handleSuccess}
          onClose={() => setFormMode(null)}
        />
      )}

      <StockMovementsPanel key={refreshKey} />
    </main>
  );
}

export default function TransactionsContent() {
  return (
    <WarehouseScopeBoundary>
      <TransactionsInner />
    </WarehouseScopeBoundary>
  );
}
