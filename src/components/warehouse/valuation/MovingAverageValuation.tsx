'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { ItemRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from '../WarehouseDataState';

interface ValuationRow {
  id: string; stock_movement_id: string; item_id: string; quantity: string;
  unit_cost_krw: string; total_cost_krw: string; method: string;
}
export default function MovingAverageValuation() {
  const { t } = useLanguage();
  const layers = useWarehouseRows<ValuationRow>('inventory-valuation-layers', 'inventory_valuation_layer');
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const error = layers.error ?? items.error;
  const loading = layers.loading || items.loading;
  return <section className="space-y-3">
    <h2 className="text-xl font-bold">{t('재고 평가 원장')}</h2>
    <WarehousePending label="현재 재고 평가액·이동평균 단가 집계는 준비 중입니다." />
    <WarehouseDataState loading={loading} error={error} retry={() => Promise.all([layers.refetch(), items.refetch()])} />
    {!error && !loading && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('품목명'), t('수량'), t('단가'), t('평가액'), t('평가 방법')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{layers.data?.map(row => <tr key={row.id}>
      <td className="p-2">{items.data?.find(item => item.id === row.item_id)?.name ?? t('품목 연결 확인 필요')}</td>
      <td>{row.quantity}</td><td>{row.unit_cost_krw} {t('원')}</td><td>{row.total_cost_krw} {t('원')}</td><td>{row.method}</td>
    </tr>)}</tbody></table>{layers.data?.length === 0 && <p>{t('평가 원장이 없습니다.')}</p>}</div>}
  </section>;
}
