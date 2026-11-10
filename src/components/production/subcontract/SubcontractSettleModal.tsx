"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { X, Receipt, AlertCircle } from 'lucide-react';
import type { SubcontractOrderSummary } from './SubcontractOrderList';

interface Props {
  isOpen: boolean;
  order: (SubcontractOrderSummary & { row_version?: string | number }) | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SubcontractSettleModal({ isOpen, order, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || undefined;

  const [settledOn, setSettledOn] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !order) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      await v2Fetch('/api/v2/production/subcontract', {
        method: 'POST',
        companyId,
        body: JSON.stringify({
          action: 'settle',
          id: order.id,
          row_version: String(order.row_version ?? '1'),
          settled_on: settledOn,
        }),
      });
      toast.success(t('외주 가공비 정산이 완료되었습니다.'));
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('외주 가공비 정산 중 오류가 발생했습니다.');
      setErrorMsg(msg);
      toast.error(msg);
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

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && (
              <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
              <div className="text-xs text-slate-500">{t('정산 대상 내역')}</div>
              <div className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('외주처')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{order.subcontractor_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('발주 문서번호')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{order.document_no}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{t('발주일자')}</span>
                  <span className="font-medium text-slate-900 dark:text-white">{order.order_date}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('정산일자')}</label>
              <input
                type="date"
                aria-label={t('정산일자')}
                value={settledOn}
                onChange={(e) => setSettledOn(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                required
              />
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
                disabled={submitting || !settledOn}
                className="flex items-center gap-1.5 rounded bg-purple-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-purple-700 disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" />
                {submitting ? t('정산 확정 중...') : t('정산 확정')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
