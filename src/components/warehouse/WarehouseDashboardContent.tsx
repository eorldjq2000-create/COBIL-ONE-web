'use client';

import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { WarehouseRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from './WarehouseDataState';
import StockBalancesPanel from './StockBalancesPanel';
import AbcXyzPanel from './AbcXyzPanel';
import WarehouseCapacityCard from './WarehouseCapacityCard';
import MovingAverageValuation from './valuation/MovingAverageValuation';

function Dashboard() {
  const { t, lang } = useLanguage();
  const warehouses = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  const urlLang = lang.toLowerCase();
  return <main className="p-6 space-y-6">
    <h1 className="text-2xl font-bold">{t('재고 대시보드')}</h1>
    <WarehouseDataState loading={warehouses.loading} error={warehouses.error} retry={warehouses.refetch} />
    {!warehouses.error && <ul className="flex flex-wrap gap-4">{warehouses.data?.map(row => <li key={row.id}>
      <Link href={`/${urlLang}/warehouse/lists/${encodeURIComponent(row.id)}`} className="inline-block min-h-11 p-3 border rounded">{row.name} ({row.code})</Link>
    </li>)}</ul>}
    <WarehousePending label="재고 합계·부족재고·만료 알림·백업·인쇄 집계는 준비 중입니다." />
    <WarehouseCapacityCard />
    <StockBalancesPanel />
    <MovingAverageValuation />
    <AbcXyzPanel />
  </main>;
}

export default function WarehouseDashboardContent() {
  return <WarehouseScopeBoundary><Dashboard /></WarehouseScopeBoundary>;
}
