"use client";

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Layers, AlertCircle } from 'lucide-react';

interface Props {
  isOpen: boolean;
  subcontractorId: string | null;
  subcontractorName: string | null;
  onClose: () => void;
}

export function SubcontractBalanceModal({ isOpen, subcontractorName, onClose }: Props) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('외주처 현황 및 잔여 재고')}</h3>
              <p className="text-xs text-slate-500">{subcontractorName || t('전체 외주처')}</p>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{t('외주처 보관 재고 및 잔여 잔액 기능 준비 중')}</span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                {t('v2 자원 표준화에 따라 외주처별 실시간 잔여 자재 및 미정산 가공비 집계 기능은 차기 자원 확장 시 제공됩니다.')}
              </p>
            </div>
            <div className="flex items-center justify-center py-6 text-xs text-slate-400">
              <Layers className="mr-1.5 h-4 w-4" />
              {t('외주처 창고 자재 잔여 목록이 준비 중입니다.')}
            </div>
            <div className="flex justify-end border-t pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
