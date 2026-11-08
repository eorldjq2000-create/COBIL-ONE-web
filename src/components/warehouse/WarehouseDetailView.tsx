'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Item } from '@/hooks/v2/useV2Item';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { WarehouseScopeBoundary, useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { uuid } from '@/hooks/warehouse/v2Schemas';
import type { WarehouseRow, LocationRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from './WarehouseDataState';
import WarehouseCapacityField from './WarehouseCapacityField';
import LocationManagerModal from './locations/LocationManagerModal';
import StockBalancesPanel from './StockBalancesPanel';

function Detail({ listId }: { listId: string }) {
  const { t } = useLanguage();
  const scope = useWarehouseScope();
  const valid = uuid.safeParse(listId).success;
  const warehouse = useV2Item<WarehouseRow>('warehouses', listId, { ...scope, enabled: scope.enabled && valid });
  const locations = useWarehouseRows<LocationRow>('stock-locations', 'stock_location', { filters: { warehouse_id: listId } }, valid);
  useV2Realtime(scope.companyId, ['warehouse'], warehouse.refetch);
  const [locationId, setLocationId] = useState('');
  const [managing, setManaging] = useState(false);
  const error = warehouse.error ?? locations.error;
  if (!valid) return <p role="alert" className="p-6">{t('올바른 창고를 선택하세요.')}</p>;
  return <main className="p-6 space-y-5">
    <WarehouseDataState loading={warehouse.loading || locations.loading} error={error}
      retry={() => Promise.all([warehouse.refetch(), locations.refetch()])} />
    {warehouse.data && !error && <>
      <h1 className="text-2xl font-bold">{warehouse.data.name} ({warehouse.data.code})</h1>
      <WarehouseCapacityField listId={listId} appUser={null} />
      <WarehousePending label="바코드 입출고·폴더 유형·폴더 이동·자재 일괄 수정·엑셀 작업은 준비 중입니다." />
      <label>{t('보관위치')}<select value={locationId} onChange={event => setLocationId(event.target.value)} className="border rounded p-2 ml-2">
        <option value="">{t('전체')}</option>{locations.data?.map(row => <option key={row.id} value={row.id}>{row.name} ({row.code})</option>)}
      </select></label>
      <button type="button" onClick={() => setManaging(true)} className="min-h-11 px-3 border rounded">{t('보관위치 관리')}</button>
      <StockBalancesPanel warehouseId={listId} locationId={locationId ? locationId : undefined} />
      {managing && <LocationManagerModal isOpen onClose={() => { setManaging(false); void locations.refetch(); }} warehouseId={listId} warehouseName={warehouse.data.name} />}
    </>}
  </main>;
}
export default function WarehouseDetailView({ listId }: { listId: string }) {
  return <WarehouseScopeBoundary><Detail key={listId} listId={listId} /></WarehouseScopeBoundary>;
}
