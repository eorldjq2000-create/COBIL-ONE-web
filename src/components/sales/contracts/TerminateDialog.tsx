"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { Ban, X } from 'lucide-react';

export interface TerminateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  contract: {
    id: string;
    contract_no?: string;
    valid_to: string;
    status: string;
  };
  onTerminated: (result: any) => void;
  onRefresh?: () => void;
}

export default function TerminateDialog({
  isOpen,
  onClose,
  contract,
}: TerminateDialogProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
        <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-2xl overflow-hidden p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Ban className="w-5 h-5 text-red-500" />
              {t('contract.screen.btn_terminate')}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-neutral-500">
            {t('계약 번호')}: <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">{contract.contract_no}</span>
          </p>

          <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-2xl text-xs text-amber-700 dark:text-amber-300">
            {t('단가계약 해지 기능은 현재 준비 중입니다. 백엔드 해지 액션 자원이 보강된 후 제공됩니다.')}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 text-neutral-700 dark:text-neutral-300"
            >
              {t('닫기')}
            </button>
            <button
              type="button"
              disabled
              className="px-4 py-2 text-xs font-bold rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed"
            >
              {t('해지 준비 중')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
