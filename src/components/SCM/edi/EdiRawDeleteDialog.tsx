'use client';

import React, { useState } from 'react';
import { X, AlertTriangle, Trash2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { validateDeleteReason } from './ediOutbound.logic';

interface EdiRawDeleteDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onDelete: (reason: string) => Promise<any>;
  isActionLoading?: boolean;
}

export default function EdiRawDeleteDialog({
  isOpen,
  onClose,
  onDelete,
  isActionLoading,
}: EdiRawDeleteDialogProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setReason('');
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = validateDeleteReason(reason);
    if (!val.valid) {
      setErrorMsg(val.error || t('삭제 사유를 입력해주세요 (1~200자)'));
      return;
    }
    const res = await onDelete(reason.trim());
    if (res?.ok !== false) {
      handleClose();
    } else if (res?.error) {
      setErrorMsg(res.error);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm">
        <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-500" />
              {t('EDI 원문 삭제')}
            </h2>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition"
              aria-label={t('닫기')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{t('원문을 지우면 되돌릴 수 없습니다')}</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('삭제 사유 (1~200자)')}
                </label>
                <span className="text-xs text-zinc-400">
                  {reason.trim().length}/200
                </span>
              </div>
              <textarea
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setErrorMsg(null);
                }}
                rows={3}
                maxLength={200}
                placeholder={t('원문 삭제 사유를 입력하세요')}
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isActionLoading}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isActionLoading || !reason.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow transition disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                {t('원문 삭제')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
