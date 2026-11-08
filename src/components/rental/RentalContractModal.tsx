'use client';

import { useState } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import type { RentalCreateInput, RentalAssetRow, RentalItemRow, RentalPartyRow } from './rentalV2Types';

export const rentalInputSchema = z.object({
  contract_no: z.string().trim().min(1).max(100), party_id: v2Uuid, rental_asset_id: v2Uuid,
  starts_on: z.iso.date(), ends_on: z.iso.date().nullable(), billing_cycle: z.string().trim().min(1).max(50),
  periodic_amount_krw: z.string().regex(/^-?\d{1,18}$/), billing_day: z.number().int().min(1).max(31).nullable(),
}).strict();
interface Props {
  isOpen: boolean; assets: RentalAssetRow[]; items: RentalItemRow[]; parties: RentalPartyRow[];
  onClose: () => void; onSubmit: (data: RentalCreateInput) => Promise<void>;
}
export function RentalContractModal({ isOpen, assets, items, parties, onClose, onSubmit }: Props) {
  const { t } = useLanguage();
  const [number, setNumber] = useState('');
  const [asset, setAsset] = useState('');
  const [party, setParty] = useState('');
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [cycle, setCycle] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('렌탈 계약 등록')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-3 w-full max-w-lg max-h-[90vh] overflow-y-auto" onSubmit={async event => {
      event.preventDefault();
      if (saving) return;
      const input = rentalInputSchema.safeParse({ contract_no: number, party_id: party, rental_asset_id: asset,
        starts_on: starts, ends_on: ends === '' ? null : ends, billing_cycle: cycle,
        periodic_amount_krw: amount, billing_day: day === '' ? null : Number(day) });
      if (!input.success || (ends && ends < starts) || !assets.some(row => row.id === asset) || !parties.some(row => row.id === party)) {
        setFailed(true); return;
      }
      setSaving(true);
      try { await onSubmit(input.data); onClose(); } catch { setFailed(true); } finally { setSaving(false); }
    }}>
      <h2>{t('렌탈 계약 등록')}</h2>
      <label className="block">{t('계약번호')}<input required maxLength={100} value={number} onChange={event => setNumber(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('렌탈 자산')}<select required value={asset} onChange={event => setAsset(event.target.value)} className="border p-2">
        <option value="">{t('선택하세요')}</option>{assets.map(row => <option key={row.id} value={row.id}>
          {row.asset_no} · {items.find(item => item.id === row.item_id)?.name ?? t('품목 이름 확인 필요')}
        </option>)}
      </select></label>
      <label className="block">{t('거래처')}<select required value={party} onChange={event => setParty(event.target.value)} className="border p-2">
        <option value="">{t('선택하세요')}</option>{parties.map(row => <option key={row.id} value={row.id}>{row.legal_name}</option>)}
      </select></label>
      <label className="block">{t('계약 시작일')}<input required type="date" value={starts} onChange={event => setStarts(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('계약 종료일')}<input type="date" min={starts} value={ends} onChange={event => setEnds(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('청구 주기')}<input required maxLength={50} value={cycle} onChange={event => setCycle(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('정기 금액(원)')}<input required inputMode="numeric" value={amount} onChange={event => setAmount(event.target.value)} className="border p-2" /></label>
      <label className="block">{t('정기 청구일')}<input type="number" min={1} max={31} value={day} onChange={event => setDay(event.target.value)} className="border p-2" /></label>
      <p>{t('임차 구분·보증금·계약 유형·메모는 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('계약 저장에 실패했습니다. 입력값을 확인하세요.')}</p>}
      <button type="button" onClick={onClose}>{t('취소')}</button>
      <button disabled={saving || !number.trim() || !asset || !party || !starts || !cycle.trim() || !amount}>{t('계약 저장')}</button>
    </form>
  </div></ModalPortal>;
}
