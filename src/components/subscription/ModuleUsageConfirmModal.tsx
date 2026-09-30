'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Clock, Check, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';

interface ModuleUsageConfirmModalProps {
  isOpen: boolean;
  moduleName: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export default function ModuleUsageConfirmModal({
  isOpen,
  moduleName,
  onConfirm,
  onClose,
}: ModuleUsageConfirmModalProps) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    try {
      setSubmitting(true);
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-50 dark:bg-blue-950/40 text-blue-600 rounded-xl">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">
              {t('무료체험 이용 안내')}
            </h3>
            <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">
              [{moduleName}]
            </p>
          </div>
        </div>

        <div className="space-y-2 text-sm text-gray-600 dark:text-neutral-300 leading-relaxed">
          <p>
            {t('현재 해당 모듈을 무료체험으로 이용 중입니다.')}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('무료체험 종료 후에는 안정적인 서비스 유지를 위해 유료 구독이 필요합니다. 계속 이용하시겠습니까?')}
          </p>
        </div>

        <div className="pt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl transition flex items-center gap-1.5"
          >
            <X className="w-4 h-4" />
            {t('나중에')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-sm transition flex items-center gap-1.5 disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {submitting ? t('처리 중...') : t('계속 사용')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
