'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { WarehousePending } from '@/components/warehouse/WarehouseDataState';
import StockBalancesPanel from '@/components/warehouse/StockBalancesPanel';

export default function ShortsContent() {
  const { t } = useLanguage();
  return <WarehouseScopeBoundary><main className="p-6 space-y-5">
    <h1 className="text-2xl font-bold">{t('부족재고')}</h1>
    <WarehousePending label="부족재고 집계·구매요청 만들기는 준비 중입니다." />
    <p>{t('현재고와 안전재고 원본을 확인하세요. 부족 여부는 아직 계산하지 않습니다.')}</p>
    <StockBalancesPanel />
  </main></WarehouseScopeBoundary>;
}
