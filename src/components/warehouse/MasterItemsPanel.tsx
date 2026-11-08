'use client';

import { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { itemCreate, itemUpdate, version } from '@/hooks/warehouse/v2Schemas';
import type { ItemRow, UomRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from './WarehouseDataState';

const emptyForm = { sku: '', name: '', base_uom_id: '', tracking_type: '', safety_stock_qty: '' };

export default function MasterItemsPanel() {
  const { t } = useLanguage();
  const messageLabels = new Map([
    ["안전재고 수량을 입력하세요.", t("안전재고 수량을 입력하세요.")],
    ["필수 항목을 올바르게 입력하고 기본단위를 선택하세요.", t("필수 항목을 올바르게 입력하고 기본단위를 선택하세요.")],
    ["저장하지 못했습니다. 새로고침 후 다시 시도하세요.", t("저장하지 못했습니다. 새로고침 후 다시 시도하세요.")],
  ]);
  const scope = useWarehouseScope();
  const items = useWarehouseRows<ItemRow>('items', 'item');
  const uoms = useWarehouseRows<UomRow>('uoms', 'uom');
  const mutation = useV2Mutation('items', scope);
  const busy = useRef(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<ItemRow | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState('');
  const setField = (key: keyof typeof emptyForm, value: string) => setForm(previous => ({ ...previous, [key]: value }));
  const startEdit = (row: ItemRow) => {
    setEditing(row);
    setForm({ sku: row.sku, name: row.name, base_uom_id: row.base_uom_id,
      tracking_type: row.tracking_type, safety_stock_qty: row.safety_stock_qty ?? '' });
    setMessage('');
    setShowForm(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || !scope.enabled) return;
    if (!form.safety_stock_qty && editing?.safety_stock_qty != null) {
      setMessage('안전재고 수량을 입력하세요.');
      return;
    }
    const safety = form.safety_stock_qty ? { safety_stock_qty: form.safety_stock_qty } : {};
    const parsed = editing ? itemUpdate.safeParse({ name: form.name, tracking_type: form.tracking_type,
      ...safety, row_version: editing.row_version }) : itemCreate.safeParse({
      sku: form.sku, name: form.name, base_uom_id: form.base_uom_id, tracking_type: form.tracking_type, ...safety });
    if (!parsed.success || (!editing && !uoms.data?.some(row => row.id === form.base_uom_id))) {
      setMessage('필수 항목을 올바르게 입력하고 기본단위를 선택하세요.');
      return;
    }
    busy.current = true;
    setMessage('');
    try {
      await mutation.mutate(parsed.data, editing ? { id: editing.id, method: 'PATCH' } : {});
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
      await items.refetch();
    } catch { setMessage('저장하지 못했습니다. 새로고침 후 다시 시도하세요.'); }
    finally { busy.current = false; }
  };
  const error = items.error ?? uoms.error;
  const rows = (items.data ?? []).filter(row => `${row.sku} ${row.name}`.toLowerCase().includes(search.toLowerCase()));
  return <main className="p-6 space-y-5 max-w-6xl mx-auto">
    <h1 className="text-2xl font-bold">{t('통합 품목대장 마스터')}</h1>
    <WarehousePending label="창고별 합계·단가·포장단위·품목 삭제는 준비 중입니다." />
    <button type="button" disabled={Boolean(error) || items.loading || uoms.loading}
      onClick={() => { setEditing(null); setForm(emptyForm); setMessage(''); setShowForm(true); }}
      className="min-h-11 px-4 border rounded">{t('신규 마스터 품목 등록')}</button>
    <label className="block">{t('품목 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border rounded p-2 ml-2" /></label>
    <WarehouseDataState loading={items.loading || uoms.loading} error={error} retry={() => Promise.all([items.refetch(), uoms.refetch()])} />
    {message && <p role="alert">{messageLabels.get(message) ?? t('처리 중 오류가 발생했습니다')}</p>}
    {showForm && <form onSubmit={save} className="p-4 border rounded space-y-3">
      <label className="block">{t('SKU')}<input required maxLength={64} disabled={Boolean(editing)} value={form.sku} onChange={event => setField('sku', event.target.value)} /></label>
      <label className="block">{t('품목명')}<input required maxLength={200} value={form.name} onChange={event => setField('name', event.target.value)} /></label>
      <label className="block">{t('기본단위')}<select required disabled={Boolean(editing)} value={form.base_uom_id} onChange={event => setField('base_uom_id', event.target.value)}>
        <option value="">{t('선택하세요')}</option>{uoms.data?.map(row => <option key={row.id} value={row.id}>{row.name} ({row.code})</option>)}
      </select></label>
      <label className="block">{t('추적 유형')}<select required value={form.tracking_type} onChange={event => setField('tracking_type', event.target.value)}>
        <option value="">{t('선택하세요')}</option>{['NONE', 'LOT', 'SERIAL'].map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label className="block">{t('안전재고')}<input inputMode="decimal" value={form.safety_stock_qty} onChange={event => setField('safety_stock_qty', event.target.value)} /></label>
      <button disabled={mutation.loading || Boolean(error)} className="min-h-11 px-4 border rounded">{t('품목 저장')}</button>
      <button type="button" disabled={mutation.loading} onClick={() => setShowForm(false)} className="min-h-11 px-4">{t('취소')}</button>
    </form>}
    {!error && !items.loading && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('SKU'), t('품목명'), t('기본단위'), t('추적 유형'), t('안전재고'), t('작업')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id}>
      <td className="p-2">{row.sku}</td><td>{row.name}</td>
      <td>{uoms.data?.find(unit => unit.id === row.base_uom_id)?.name ?? t('단위 연결 확인 필요')}</td>
      <td>{row.tracking_type}</td><td>{row.safety_stock_qty ?? t('미설정')}</td>
      <td><button type="button" disabled={!version.safeParse(row.row_version).success || mutation.loading}
        onClick={() => startEdit(row)} className="min-h-11 px-3">{t('품목 수정')}</button></td>
    </tr>)}</tbody></table>{rows.length === 0 && <p>{t('등록된 품목이 없습니다.')}</p>}</div>}
  </main>;
}
