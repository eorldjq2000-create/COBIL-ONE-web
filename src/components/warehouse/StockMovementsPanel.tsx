'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { MovementRow, ItemRow, LocationRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState } from './WarehouseDataState';

export default function StockMovementsPanel() {
  const { t } = useLanguage();
  const movements = useWarehouseRows<MovementRow>('stock-movements', 'stock_movement');
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location');
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState('');
  const error = movements.error ?? items.error ?? locations.error;
  const loading = movements.loading || items.loading || locations.loading;
  const rows = movements.data?.filter(row => {
    const item = items.data?.find(candidate => candidate.id === row.item_id);
    return (!month || row.movement_date.startsWith(month)) &&
      `${row.movement_no} ${item?.name ?? ''} ${item?.sku ?? ''}`.toLowerCase().includes(search.toLowerCase());
  }) ?? [];
  const locationName = (id?: string | null) => id ? locations.data?.find(row => row.id === id)?.name ?? t('위치 연결 확인 필요') : t('해당 없음');
  const refresh = () => Promise.all([movements.refetch(), items.refetch(), locations.refetch()]);
  return <section className="space-y-4">
    <h2 className="text-2xl font-bold">{t('입출고 수불 내역')}</h2>
    <label>{t('수불 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border rounded p-2 ml-2" /></label>
    <label>{t('조회 월')}<input type="month" value={month} onChange={event => setMonth(event.target.value)} className="border rounded p-2 ml-2" /></label>
    <WarehouseDataState loading={loading} error={error} retry={refresh} />
    {!error && !loading && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('수불번호'), t('품목명'), t('수량'), t('일자'), t('이동 유형'), t('출발 위치'), t('도착 위치'), t('원천 유형')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id}><td className="p-2">{row.movement_no}</td>
      <td>{items.data?.find(item => item.id === row.item_id)?.name ?? t('품목 연결 확인 필요')}</td>
      <td>{row.quantity}</td><td>{row.movement_date}</td><td>{row.movement_type}</td>
      <td>{locationName(row.from_location_id)}</td><td>{locationName(row.to_location_id)}</td><td>{row.source_type}</td>
    </tr>)}</tbody></table>{rows.length === 0 && <p>{t('수불 내역이 없습니다.')}</p>}</div>}
  </section>;
}
