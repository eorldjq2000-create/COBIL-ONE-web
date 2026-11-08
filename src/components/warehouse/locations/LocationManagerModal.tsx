'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useLocations } from './useLocations';
import type { LocationRow } from '@/hooks/warehouse/v2Types';
import { version } from '@/hooks/warehouse/v2Schemas';
import { WarehouseDataState, WarehousePending } from '../WarehouseDataState';

interface Props { isOpen: boolean; onClose: () => void; warehouseId: string; warehouseName?: string }
const empty = { code: '', name: '', location_type: '' };
export default function LocationManagerModal({ isOpen, onClose, warehouseId, warehouseName }: Props) {
  const { t } = useLanguage();
  const messageLabels = new Map([
    ["보관위치를 저장하지 못했습니다. 필수 항목을 확인하세요.", t("보관위치를 저장하지 못했습니다. 필수 항목을 확인하세요.")],
  ]);
  const locations = useLocations(isOpen ? warehouseId : null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<LocationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!isOpen) return null;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const result = editing ? await locations.editLocation(editing.id, { name: form.name, location_type: form.location_type })
      : await locations.addLocation(form);
    setBusy(false);
    if (!result.ok) { setError('보관위치를 저장하지 못했습니다. 필수 항목을 확인하세요.'); return; }
    setForm(empty);
    setEditing(null);
    setError('');
  };
  return <ModalPortal><div className="fixed inset-0 z-50 bg-black/50 p-4 grid place-items-center">
    <section role="dialog" aria-modal="true" aria-label={t('보관위치 관리')} className="bg-white dark:bg-neutral-900 rounded p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto space-y-4">
      <h2 className="text-xl font-bold">{t('보관위치 관리')} {warehouseName}</h2>
      <WarehousePending label="구역·랙·칸·위치 코드 변경·사용 중지는 준비 중입니다." />
      <WarehouseDataState loading={locations.loading} error={locations.error} retry={locations.refresh} />
      {error && <p role="alert">{messageLabels.get(error) ?? t('처리 중 오류가 발생했습니다')}</p>}
      <form onSubmit={submit} className="space-y-3 border rounded p-3">
        <label className="block">{t('위치 코드')}<input required disabled={Boolean(editing)} value={form.code} onChange={event => setForm({ ...form, code: event.target.value })} /></label>
        <label className="block">{t('위치명')}<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <label className="block">{t('위치 유형')}<select required value={form.location_type} onChange={event => setForm({ ...form, location_type: event.target.value })}>
          <option value="">{t('선택하세요')}</option>{['INTERNAL', 'TRANSIT', 'QC', 'SUBCONTRACT', 'CUSTOMER', 'SCRAP'].map(value => <option key={value}>{value}</option>)}
        </select></label>
        <button disabled={busy || Boolean(locations.error)} className="min-h-11 px-3 border rounded">{editing ? t('위치 수정 저장') : t('위치 추가')}</button>
        {editing && <button type="button" disabled={busy} onClick={() => { setEditing(null); setForm(empty); }} className="min-h-11 px-3">{t('취소')}</button>}
      </form>
      {!locations.error && <ul>{locations.locations.map(row => <li key={row.id} className="p-2 border-b flex gap-4 items-center">
        <span>{row.code}</span><span>{row.name}</span><span>{row.location_type}</span>
        <button type="button" disabled={busy || !version.safeParse(row.row_version).success} className="min-h-11 px-3"
          onClick={() => { setEditing(row); setForm({ code: row.code, name: row.name, location_type: row.location_type }); }}>{t('위치 수정')}</button>
      </li>)}</ul>}
      <button type="button" disabled={busy} onClick={onClose} className="min-h-11 px-3 border rounded">{t('닫기')}</button>
    </section></div></ModalPortal>;
}
