'use client';

import { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { rentalInputSchema } from './RentalContractModal';
import { formatKrw, rentalTransitions, type RentalContractRow, type RentalCreateInput } from './rentalV2Types';

type Editable = Pick<RentalCreateInput, 'ends_on' | 'billing_cycle' | 'periodic_amount_krw' | 'billing_day'>;
const editSchema = rentalInputSchema.pick({ ends_on: true, billing_cycle: true, periodic_amount_krw: true, billing_day: true });
interface Props {
  contract: RentalContractRow | null; isOpen: boolean; onClose: () => void;
  onTransition: (status: string) => Promise<void>; onUpdate: (input: Editable) => Promise<void>;
}
export function RentalDetailModal({ contract, isOpen, onClose, onTransition, onUpdate }: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["DRAFT", t("DRAFT")],
    ["ACTIVE", t("ACTIVE")],
    ["SUSPENDED", t("SUSPENDED")],
    ["TERMINATED", t("TERMINATED")],
    ["EXPIRED", t("EXPIRED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const [ends, setEnds] = useState(contract?.ends_on ?? '');
  const [cycle, setCycle] = useState(contract?.billing_cycle ?? '');
  const [amount, setAmount] = useState(contract?.periodic_amount_krw ?? '');
  const [day, setDay] = useState(contract?.billing_day?.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!contract || !isOpen) return null;
  const editable = contract.status === 'DRAFT';
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={contract.contract_no}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-xl space-y-3">
      <h2>{contract.contract_no} · {statusLabels.get(contract.status) ?? t('상태 확인 필요')}</h2>
      <p>{formatKrw(contract.periodic_amount_krw) ?? t('금액 확인 필요')}</p>
      <form className="space-y-3" onSubmit={async event => {
        event.preventDefault();
        if (!editable || saving) return;
        const input = editSchema.safeParse({ ends_on: ends === '' ? null : ends, billing_cycle: cycle,
          periodic_amount_krw: amount, billing_day: day === '' ? null : Number(day) });
        if (!input.success || (ends && ends < contract.starts_on)) { setFailed(true); return; }
        setSaving(true); setFailed(false);
        try { await onUpdate(input.data); } catch { setFailed(true); } finally { setSaving(false); }
      }}>
        <fieldset disabled={!editable || saving} className="space-y-2">
          <label className="block">{t('계약 종료일')}<input type="date" value={ends} min={contract.starts_on} onChange={event => setEnds(event.target.value)} className="border p-2" /></label>
          <label className="block">{t('청구 주기')}<input required maxLength={50} value={cycle} onChange={event => setCycle(event.target.value)} className="border p-2" /></label>
          <label className="block">{t('정기 금액(원)')}<input required value={amount} onChange={event => setAmount(event.target.value)} className="border p-2" /></label>
          <label className="block">{t('정기 청구일')}<input type="number" min={1} max={31} value={day} onChange={event => setDay(event.target.value)} className="border p-2" /></label>
          <button disabled={!editable || saving}>{t('계약 수정')}</button>
        </fieldset>
      </form>
      {(rentalTransitions[contract.status] ?? []).map(status => <button key={status} disabled={saving} onClick={async () => {
        setSaving(true); setFailed(false);
        try { await onTransition(status); } catch { setFailed(true); } finally { setSaving(false); }
      }}>{t('상태 변경')}: {statusLabels.get(status) ?? t('상태 확인 필요')}</button>)}
      {failed && <p role="alert">{t('계약 변경에 실패했습니다.')}</p>}
      <p>{t('보증금 정산·회수·변경 이력·상태 변경 메모는 준비 중입니다.')}</p>
      <button onClick={onClose}>{t('닫기')}</button>
    </section>
  </div></ModalPortal>;
}
