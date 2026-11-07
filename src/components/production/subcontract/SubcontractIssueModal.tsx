"use client";

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, AlertCircle } from 'lucide-react';
import type { SubcontractOrderSummary } from './SubcontractOrderList';

interface Props {
  isOpen: boolean;
  order: SubcontractOrderSummary | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SubcontractIssueModal({ isOpen, order, onClose }: Props) {
  const { t } = useLanguage();

  if (!isOpen || !order) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('사급 자재 출고')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{t('사급 자재 출고 기능 준비 중')}</span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                {t('서버 자원(subcontract-material-issues) readOnly 규격으로 인해 출고 등록 기능이 준비 중입니다.')}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <div className="font-semibold text-slate-700 dark:text-slate-300">
                {order.document_no} ({order.subcontractor_name})
              </div>
              <div className="mt-1 text-slate-500">
                {t('발주일자')}: {order.order_date}
              </div>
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
                type="button"
                disabled
                className="cursor-not-allowed rounded bg-blue-600/50 px-4 py-2 text-sm font-semibold text-white shadow"
              >
                {t('출고 처리 (준비 중)')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
