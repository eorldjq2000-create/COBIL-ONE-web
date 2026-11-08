'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { ItemRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from '@/components/warehouse/WarehouseDataState';

interface SerialRow { id: string; item_id: string; serial_no: string; lot_id: string | null; status: string }
interface LotRow { id: string; item_id: string; lot_no: string; manufactured_on: string | null; expires_on: string | null }

function SerialLedger() {
  const { t } = useLanguage();
  const serials = useWarehouseRows<SerialRow>('inventory-serials', 'inventory_serial');
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const lots = useWarehouseRows<LotRow>('inventory-lots', 'inventory_lot');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const error = serials.error ?? items.error ?? lots.error;
  const loading = serials.loading || items.loading || lots.loading;
  const refresh = () => Promise.all([serials.refetch(), items.refetch(), lots.refetch()]);
  const itemName = (id: string) => items.data?.find(item => item.id === id)?.name ?? t('품목 연결 확인 필요');
  const lotName = (id: string | null) => id ? lots.data?.find(lot => lot.id === id)?.lot_no ?? t('LOT 연결 확인 필요') : t('미지정');
  const rows = serials.data?.filter(row => (!status || row.status === status) &&
    `${row.serial_no} ${itemName(row.item_id)}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  const selected = serials.data?.find(row => row.id === selectedId);
  return <main className="p-6 space-y-5">
    <h1 className="text-2xl font-bold">{t('시리얼 번호 관리')}</h1>
    <WarehousePending label="시리얼 이력·출하 거래처·보증 정보는 준비 중입니다." />
    <label>{t('시리얼 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border p-2 ml-2" /></label>
    <label>{t('상태')}<select value={status} onChange={event => setStatus(event.target.value)} className="border p-2 ml-2">
      <option value="">{t('전체')}</option>{[...new Set(serials.data?.map(row => row.status))].map(value => <option key={value}>{value}</option>)}
    </select></label>
    <WarehouseDataState loading={loading} error={error} retry={refresh} />
    {!error && !loading && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('시리얼 번호'), t('품목명'), t('LOT'), t('상태'), t('상세')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id}><td className="p-2">{row.serial_no}</td>
      <td>{itemName(row.item_id)}</td><td>{lotName(row.lot_id)}</td><td>{row.status}</td>
      <td><button type="button" onClick={() => setSelectedId(row.id)} className="min-h-11 px-3">{t('시리얼 상세')}</button></td>
    </tr>)}</tbody></table>{rows.length === 0 && <p>{t('시리얼 목록이 없습니다.')}</p>}</div>}
    {selected && !error && <ModalPortal><div className="fixed inset-0 bg-black/50 grid place-items-center z-50">
      <section role="dialog" aria-modal="true" aria-label={t('시리얼 상세')} className="p-6 bg-white dark:bg-neutral-900 rounded space-y-3">
        <h2>{selected.serial_no}</h2><p>{itemName(selected.item_id)}</p><p>{lotName(selected.lot_id)}</p><p>{selected.status}</p>
        <button type="button" onClick={() => setSelectedId(null)} className="min-h-11 px-3">{t('닫기')}</button>
      </section></div></ModalPortal>}
  </main>;
}

export function SerialLedgerContent() {
  return <WarehouseScopeBoundary><SerialLedger /></WarehouseScopeBoundary>;
}
