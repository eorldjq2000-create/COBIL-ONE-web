'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { BalanceRow, ItemRow, WarehouseRow, LocationRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState } from './WarehouseDataState';

export default function StockBalancesPanel({ warehouseId, locationId }: { warehouseId?: string; locationId?: string }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const balances = useWarehouseRows<BalanceRow>('stock-balances', 'stock_balance', {
    filters: { warehouse_id: warehouseId, location_id: locationId },
  });
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const warehouses = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location', { filters: { warehouse_id: warehouseId } });
  const error = balances.error ?? items.error ?? warehouses.error ?? locations.error;
  const loading = balances.loading || items.loading || warehouses.loading || locations.loading;
  const rows = (balances.data ?? []).filter(row => {
    const item = items.data?.find(candidate => candidate.id === row.item_id);
    return item && `${item.name} ${item.sku}`.toLowerCase().includes(search.toLowerCase());
  });
  const refresh = () => Promise.all([balances.refetch(), items.refetch(), warehouses.refetch(), locations.refetch()]);
  return <section className="space-y-3">
    <h2 className="text-xl font-bold">{t('재고 잔액')}</h2>
    <label>{t('재고 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border rounded p-2 ml-2" /></label>
    <button type="button" onClick={() => void refresh()} disabled={loading} className="min-h-11 px-3">{t('새로고침')}</button>
    <WarehouseDataState loading={loading} error={error} retry={refresh} />
    {!loading && !error && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('품목명'), t('SKU'), t('창고'), t('위치'), t('현재고'), t('예약'), t('보류'), t('안전재고')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{(search ? rows : balances.data ?? []).map(row => {
      const item = items.data?.find(candidate => candidate.id === row.item_id);
      return <tr key={row.id}><td className="p-2">{item?.name ?? t('품목 연결 확인 필요')}</td><td>{item?.sku ?? t('품목 연결 확인 필요')}</td>
        <td>{warehouses.data?.find(candidate => candidate.id === row.warehouse_id)?.name ?? t('창고 연결 확인 필요')}</td>
        <td>{locations.data?.find(candidate => candidate.id === row.location_id)?.name ?? t('위치 연결 확인 필요')}</td>
        <td>{row.on_hand}</td><td>{row.reserved}</td><td>{row.hold}</td><td>{item?.safety_stock_qty ?? t('미설정')}</td>
      </tr>;
    })}</tbody></table>{balances.data?.length === 0 && <p>{t('등록된 재고 잔액이 없습니다.')}</p>}</div>}
  </section>;
}
