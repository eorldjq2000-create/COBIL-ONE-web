'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { formatKrw, type BillingRow, type RentalContractRow } from './rentalV2Types';

const scheduleSchema = z.object({
  rental_contract_id: v2Uuid, billing_date: z.iso.date(), amount_krw: z.string().regex(/^-?\d{1,18}$/),
  idempotency_key: z.string().min(1).max(200),
}).strict();
export function RentalBillingTab({ contracts }: { contracts: RentalContractRow[] }) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["SCHEDULED", t("SCHEDULED")],
    ["GENERATED", t("GENERATED")],
    ["PAID", t("PAID")],
    ["VOID", t("VOID")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const scope = useCollaborationV2();
  const list = useV2List<BillingRow>('rental-billing-schedules', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('rental-billing-schedules', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['rental_billing_schedule'], list.refetch);
  const [contract, setContract] = useState('');
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [failed, setFailed] = useState(false);
  return <section className="space-y-4">
    <h2>{t('청구 일정')}</h2>
    <V2LoadState error={list.error || realtimeError} loading={list.loading} retry={list.refetch} />
    <form className="border rounded p-4 space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (!scope.ready || write.loading) return;
      const input = scheduleSchema.safeParse({
        rental_contract_id: contract, billing_date: date, amount_krw: amount,
        idempotency_key: 'rental-schedule:' + contract + ':' + date,
      });
      if (!input.success || !contracts.some(row => row.id === contract)) { setFailed(true); return; }
      try { await write.mutate(input.data); setFailed(false); await list.refetch(); }
      catch { setFailed(true); }
    }}>
      <label>{t('청구 계약')}<select required value={contract} onChange={event => setContract(event.target.value)} className="border p-2">
        <option value="">{t('선택하세요')}</option>{contracts.map(row => <option key={row.id} value={row.id}>{row.contract_no}</option>)}
      </select></label>
      <label>{t('청구일')}<input required type="date" value={date} onChange={event => setDate(event.target.value)} className="border p-2" /></label>
      <label>{t('청구 금액(원)')}<input required inputMode="numeric" value={amount} onChange={event => setAmount(event.target.value)} className="border p-2" /></label>
      <button disabled={write.loading || !contract || !date || !amount}>{t('청구 일정 등록')}</button>
      {failed && <p role="alert">{t('청구 일정 등록에 실패했습니다.')}</p>}
    </form>
    <p>{t('월별 전표 자동 생성·공급가액·부가세·전표 연결은 준비 중입니다.')}</p>
    <button disabled>{t('청구 전표 생성')} · {t('준비 중')}</button>
    <ul>{(list.data ?? []).map(row => <li key={row.id} className="border rounded p-3">
      {contracts.find(item => item.id === row.rental_contract_id)?.contract_no ?? t('계약 확인 필요')} · {row.billing_date} · {formatKrw(row.amount_krw) ?? t('금액 확인 필요')} · {statusLabels.get(row.status) ?? t('상태 확인 필요')}
    </li>)}</ul>
  </section>;
}
