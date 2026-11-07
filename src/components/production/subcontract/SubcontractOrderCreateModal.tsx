"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2List } from '@/hooks/v2/useV2List';
import { X, Info } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface PartyItem {
  id: string;
  party_code?: string;
  legal_name?: string;
  trade_name?: string;
}

export function SubcontractOrderCreateModal({ isOpen, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const { data: partiesData } = useV2List<PartyItem>('parties');
  const { mutate: createOrder, loading: submitting } = useV2Mutation('subcontract-orders');

  const [subcontractorId, setSubcontractorId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!subcontractorId) {
      setErrorMsg(t('외주처를 선택해주세요.'));
      return;
    }

    try {
      await createOrder({
        subcontractor_id: subcontractorId,
        order_date: orderDate,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(t('외주 발주 생성 중 오류가 발생했습니다.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('신규 외주 발주 등록')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('외주처')}</label>
              <select
                aria-label={t('외주처')}
                value={subcontractorId}
                onChange={(e) => setSubcontractorId(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{t('외주처 선택')}</option>
                {(partiesData || []).map((p: PartyItem) => (
                  <option key={p.id} value={p.id}>{p.legal_name || p.party_code || p.id}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('발주일자')}</label>
              <input
                type="date"
                aria-label={t('발주일자')}
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <Info className="h-4 w-4 shrink-0 text-blue-500" />
                <span>{t('외주 발주 자원 안내')}</span>
              </div>
              <p className="mt-1">
                {t('v2 자원(subcontract-orders) 표준에 따라 기본 발주 문서가 등록됩니다. 품목·수량·단가(subcontract-order-lines) 입력은 자원 보강 후 순차 지원됩니다.')}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting || !subcontractorId}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? t('저장 중...') : t('외주 발주 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
