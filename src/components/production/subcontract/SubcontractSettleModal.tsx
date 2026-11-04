"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, CheckCircle2 } from 'lucide-react';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';
import { formatKrw, formatNumber } from './subcontractUtils';

interface Props {
  isOpen: boolean;
  order: SubcontractOrder | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function SubcontractSettleModal({ isOpen, order, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !order) return null;

  const expectedAmount = Math.floor((order.received_qty || 0) * (order.unit_price || 0));
  const remainingSettle = Math.max(0, expectedAmount - (order.settled_amount || 0));

  const handleSettle = async () => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/production/subcontract/orders/${order.id}/settle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `SETTLE_${order.id}_${Date.now()}`,
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '정산 처리에 실패했습니다.');
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('외주 정산 처리 중 오류가 발생했습니다. (마감 월 확인 필요)'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('외주 가공비 정산')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500">{t('정산 대상 내역')}</div>
              <div className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('외주처')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{order.subcontractor_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('가공품')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{order.item_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('입고 수량')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{formatNumber(order.received_qty)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('가공 단가')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{formatKrw(order.unit_price)}</span>
                </div>
              </div>
              <div className="mt-3 border-t pt-3 dark:border-slate-700">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{t('정산 확정 금액')}</span>
                  <span className="text-lg font-bold text-purple-600 dark:text-purple-400">{formatKrw(remainingSettle)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {t('정산 확정 시 매입채무(외상매입금) 및 회계 전표가 자동 생성됩니다.')}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="rounded px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                {t('취소')}
              </button>
              <button
                type="button"
                onClick={handleSettle}
                disabled={submitting || remainingSettle <= 0}
                className="flex items-center rounded bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {submitting ? t('정산 중...') : t('정산 확정')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
