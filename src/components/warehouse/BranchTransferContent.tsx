'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { WarehousePending } from './WarehouseDataState';
import StockMovementsPanel from './StockMovementsPanel';

export default function BranchTransferContent() {
  const { t } = useLanguage();
  return <WarehouseScopeBoundary><main className="p-6 space-y-5">
    <h1 className="text-2xl font-bold">{t('창고 재고이동')}</h1>
    <WarehousePending label="창고 간 재고 이동 요청은 준비 중입니다." />
    <StockMovementsPanel />
  </main></WarehouseScopeBoundary>;
}
