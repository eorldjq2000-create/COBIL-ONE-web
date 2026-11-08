'use client';

import { useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { partyCreate, partyUpdate, version } from '@/hooks/warehouse/v2Schemas';
import type { PartyRow } from '@/hooks/warehouse/v2Types';
import { WarehouseDataState, WarehousePending } from '../WarehouseDataState';

const blank = { party_code: '', legal_name: '', trade_name: '' };
export default function PartiesPanel() {
  const { t } = useLanguage();
  const messageLabels = new Map([
    ["거래처 코드와 회사명을 올바르게 입력하세요.", t("거래처 코드와 회사명을 올바르게 입력하세요.")],
    ["저장하지 못했습니다. 새로고침 후 다시 시도하세요.", t("저장하지 못했습니다. 새로고침 후 다시 시도하세요.")],
  ]);
  const scope = useWarehouseScope();
  const parties = useWarehouseRows<PartyRow>('parties', 'party');
  const mutation = useV2Mutation('parties', scope);
  const busy = useRef(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<PartyRow | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || !scope.enabled) return;
    const names = { legal_name: form.legal_name, trade_name: form.trade_name.trim() ? form.trade_name : null };
    const parsed = editing ? partyUpdate.safeParse({ ...names, row_version: editing.row_version })
      : partyCreate.safeParse({ ...names, party_code: form.party_code });
    if (!parsed.success) { setError('거래처 코드와 회사명을 올바르게 입력하세요.'); return; }
    busy.current = true;
    setError('');
    try {
      await mutation.mutate(parsed.data, editing ? { id: editing.id, method: 'PATCH' } : {});
      setOpen(false);
      await parties.refetch();
    } catch { setError('저장하지 못했습니다. 새로고침 후 다시 시도하세요.'); }
    finally { busy.current = false; }
  };
  const rows = parties.data?.filter(row => `${row.party_code} ${row.legal_name} ${row.trade_name ?? ''}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  return <main className="p-6 max-w-5xl mx-auto space-y-5">
    <h1 className="text-2xl font-bold">{t('거래처 관리')}</h1>
    <WarehousePending label="연락처·이메일·창고 연결·명함 스캔·발주 차단·거래처 삭제는 준비 중입니다." />
    <WarehousePending label="포털 초대 링크·담당자 계정·접속 기록은 준비 중입니다." />
    <button type="button" disabled={parties.loading || Boolean(parties.error)} className="min-h-11 px-3 border rounded"
      onClick={() => { setEditing(null); setForm(blank); setError(''); setOpen(true); }}>{t('새 거래처 등록')}</button>
    <label className="block">{t('거래처 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border rounded p-2 ml-2" /></label>
    <WarehouseDataState loading={parties.loading} error={parties.error} retry={parties.refetch} />
    {error && <p role="alert">{messageLabels.get(error) ?? t('처리 중 오류가 발생했습니다')}</p>}
    {open && <form onSubmit={save} className="p-4 border rounded space-y-3">
      <label className="block">{t('거래처 코드')}<input required maxLength={50} disabled={Boolean(editing)} value={form.party_code} onChange={event => setForm({ ...form, party_code: event.target.value })} /></label>
      <label className="block">{t('회사명')}<input required maxLength={200} value={form.legal_name} onChange={event => setForm({ ...form, legal_name: event.target.value })} /></label>
      <label className="block">{t('상호명')}<input maxLength={200} value={form.trade_name} onChange={event => setForm({ ...form, trade_name: event.target.value })} /></label>
      <button disabled={mutation.loading || Boolean(parties.error)} className="min-h-11 px-3 border rounded">{t('거래처 저장')}</button>
      <button type="button" disabled={mutation.loading} onClick={() => setOpen(false)} className="min-h-11 px-3">{t('취소')}</button>
    </form>}
    {!parties.error && !parties.loading && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>
      {[t('거래처 코드'), t('회사명'), t('상호명'), t('작업')].map(label => <th key={label} className="p-2">{label}</th>)}
    </tr></thead><tbody>{rows.map(row => <tr key={row.id}><td className="p-2">{row.party_code}</td><td>{row.legal_name}</td><td>{row.trade_name ?? t('미설정')}</td>
      <td><button type="button" disabled={mutation.loading || !version.safeParse(row.row_version).success} className="min-h-11 px-3"
        onClick={() => { setEditing(row); setForm({ party_code: row.party_code, legal_name: row.legal_name, trade_name: row.trade_name ?? '' }); setOpen(true); setError(''); }}>{t('거래처 수정')}</button></td>
    </tr>)}</tbody></table>{rows.length === 0 && <p>{t('등록된 거래처가 없거나 검색 결과가 없습니다.')}</p>}</div>}
  </main>;
}
