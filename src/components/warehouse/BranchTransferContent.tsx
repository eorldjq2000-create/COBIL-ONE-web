'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { ItemRow, LocationRow } from '@/hooks/warehouse/v2Types';
import StockMovementsPanel from './StockMovementsPanel';
import BranchTransferForm from './BranchTransferForm';

function BranchTransferInner() {
  const { t } = useLanguage();
  const [refreshKey, setRefreshKey] = useState(0);

  const items = useWarehouseRows<ItemRow>('items', 'item');
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location');

  return (
    <main className="p-6 space-y-5">
      <h1 className="text-2xl font-bold">{t('창고 재고이동')}</h1>
      <BranchTransferForm
        items={items.data ?? []}
        locations={locations.data ?? []}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />
      <StockMovementsPanel key={refreshKey} />
    </main>
  );
}

export default function BranchTransferContent() {
  return (
    <WarehouseScopeBoundary>
      <BranchTransferInner />
    </WarehouseScopeBoundary>
  );
}
