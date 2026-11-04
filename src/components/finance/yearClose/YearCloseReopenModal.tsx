'use client';

import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

interface YearCloseReopenModalProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  onConfirmReopen: (reason: string) => Promise<boolean>;
  isActing: boolean;
}

export function YearCloseReopenModal({
  isOpen,
  onClose,
  year,
  onConfirmReopen,
  isActing,
}: YearCloseReopenModalProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setValidationError(t('재오픈 사유는 필수입니다.'));
      return;
    }
    setValidationError(null);
    const success = await onConfirmReopen(reason.trim());
    if (success) {
      setReason('');
      onClose();
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="year-close-reopen-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        onClick={onClose}
      >
        <div
          role="document"
          className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 id="year-close-reopen-title" className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                {year} {t('결산 재오픈')}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              aria-label={t('닫기')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              <p className="font-semibold">{t('결산 재오픈 안내')}:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>{t('결산 시 생성된 손익 대체 전표와 차기 이월 전표가 역분개로 취소됩니다.')}</li>
                <li>{t('12월 잠금이 해제되고 회계연도 상태가 열림으로 변경됩니다.')}</li>
                <li>{t('재오픈 이력(일시, 실행자, 사유)은 영구 보존됩니다.')}</li>
              </ul>
            </div>

            <div>
              <label htmlFor="reopen-reason" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {t('재오픈 사유')} <span className="text-red-500">*</span>
              </label>
              <textarea
                id="reopen-reason"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder={t('재오픈 사유를 입력하세요 (필수)')}
                className="mt-1 w-full rounded-xl border border-neutral-300 p-2.5 text-xs text-neutral-800 focus:border-blue-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
              />
              {validationError && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{validationError}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isActing}
                className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isActing || !reason.trim()}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-neutral-300 dark:disabled:bg-neutral-800"
              >
                {isActing ? t('재오픈 처리 중...') : t('재오픈 실행')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
