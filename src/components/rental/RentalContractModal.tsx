import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import type { ContractKind, ContractType } from '@/lib/rental/types';
import { X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  defaultKind: ContractKind;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
}

export function RentalContractModal({ isOpen, defaultKind, onClose, onSubmit }: Props) {
  const { t } = useLanguage();
  const [kind, setKind] = useState<ContractKind>(defaultKind);
  const [assetName, setAssetName] = useState('');
  const [assetId, setAssetId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientId, setClientId] = useState('');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2027-12-31');
  const [monthlyFee, setMonthlyFee] = useState(150000);
  const [deposit, setDeposit] = useState(500000);
  const [billingDay, setBillingDay] = useState(25);
  const [contractType, setContractType] = useState<ContractType>('PeriodicRent');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        kind,
        asset_name: assetName,
        asset_id: assetId || `AST-${Date.now().toString(36).slice(-4)}`,
        client_name: clientName,
        client_id: clientId || `CLI-${Date.now().toString(36).slice(-4)}`,
        start_date: startDate,
        end_date: endDate,
        monthly_fee: Number(monthlyFee),
        deposit: Number(deposit),
        billing_day: Number(billingDay),
        contract_type: contractType,
        notes,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-lg w-full space-y-4 shadow-xl border border-gray-200 dark:border-neutral-800">
          <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              {kind === 'RENTAL' ? t('대여(렌탈) 계약 등록') : t('임차(리스) 계약 등록')}
            </h2>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-gray-500 font-medium">{t('구분')}</label>
                <select value={kind} onChange={(e) => setKind(e.target.value as ContractKind)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700">
                  <option value="RENTAL">{t('대여(렌탈)')}</option>
                  <option value="LEASE">{t('임차(리스)')}</option>
                </select>
              </div>
              <div>
                <label className="text-gray-500 font-medium">{t('소멸시효 계약유형')}</label>
                <select value={contractType} onChange={(e) => setContractType(e.target.value as ContractType)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700">
                  <option value="PeriodicRent">{t('정기대여 (3년 시효)')}</option>
                  <option value="SimpleRent">{t('단기대여 (1년 시효)')}</option>
                  <option value="FinancialLease">{t('금융리스 (5년 시효)')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-gray-500 font-medium">{t('자산명')}</label>
                <input type="text" required placeholder={t('정수기 ×5')} value={assetName} onChange={(e) => setAssetName(e.target.value)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
              <div>
                <label className="text-gray-500 font-medium">{t('거래처명')}</label>
                <input type="text" required placeholder={t('한빛상사')} value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-gray-500 font-medium">{t('계약 시작일')}</label>
                <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
              <div>
                <label className="text-gray-500 font-medium">{t('계약 종료일')}</label>
                <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-gray-500 font-medium">{t('월 대여료 (원)')}</label>
                <input type="number" min="0" required value={monthlyFee} onChange={(e) => setMonthlyFee(Number(e.target.value))} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
              <div>
                <label className="text-gray-500 font-medium">{t('보증금 (원)')}</label>
                <input type="number" min="0" value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
              <div>
                <label className="text-gray-500 font-medium">{t('정기 청구일 (일)')}</label>
                <input type="number" min="1" max="31" value={billingDay} onChange={(e) => setBillingDay(Number(e.target.value))} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
              </div>
            </div>

            <div>
              <label className="text-gray-500 font-medium">{t('비고/메모')}</label>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('계약 특약사항 등')} className="w-full mt-1 border p-2 rounded bg-transparent dark:border-neutral-700" />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t dark:border-neutral-800">
              <button type="button" onClick={onClose} className="px-4 py-2 border rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50">{t('취소')}</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">
                {submitting ? t('저장 중...') : t('계약 저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
