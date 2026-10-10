import React, { useState, useEffect } from 'react';
import { X, Loader2, AlertTriangle } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { newIdempotencyKey } from './issueForm.logic';

interface CancelDialogProps {
  isOpen: boolean;
  issueId: string | null;
  onClose: () => void;
  onConfirm: (id: string, key: string) => Promise<void>;
}

export function CancelDialog({ isOpen, issueId, onClose, onConfirm }: CancelDialogProps) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [cancelKey, setCancelKey] = useState('');

  useEffect(() => {
    if (isOpen) setCancelKey(newIdempotencyKey());
  }, [isOpen]);

  if (!isOpen || !issueId) return null;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(issueId, cancelKey);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-neutral-200 dark:border-slate-800 p-5 max-w-md w-full shadow-2xl relative text-xs">
          <div className="flex justify-between items-center mb-3">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5 text-rose-600">
              <AlertTriangle className="w-4 h-4" />{t('발행 취소 확인')}
            </h4>
            <button onClick={onClose} disabled={submitting} className="p-1 text-slate-400 hover:text-black dark:hover:text-white rounded-lg"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
            {t('택배사가 아직 가져가지 않았을 때만 취소됩니다. 취소하면 이 송장은 쓸 수 없고 코인이 반환됩니다.')}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={submitting} className="px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold">{t('닫기')}</button>
            <button type="button" onClick={handleConfirm} disabled={submitting} className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1">
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {submitting ? t('취소 중...') : t('발행 취소')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

interface ReasonDialogProps {
  isOpen: boolean;
  title: string;
  desc: string;
  confirmText: string;
  issueId: string | null;
  onClose: () => void;
  onConfirm: (id: string, reason: string) => Promise<void>;
}

export function ReasonDialog({ isOpen, title, desc, confirmText, issueId, onClose, onConfirm }: ReasonDialogProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  if (!isOpen || !issueId) return null;

  const trimmed = reason.trim();
  const isValid = trimmed.length >= 5 && trimmed.length <= 200;

  const handleSubmit = async () => {
    if (!isValid || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(issueId, trimmed);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-neutral-200 dark:border-slate-800 p-5 max-w-md w-full shadow-2xl relative text-xs">
          <div className="flex justify-between items-center mb-3">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-500" />{title}
            </h4>
            <button onClick={onClose} disabled={submitting} className="p-1 text-slate-400 hover:text-black dark:hover:text-white rounded-lg"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-3">{desc}</p>
          <div className="mb-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t('사유 입력 (5~200자)')}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('상세 사유를 입력하세요 (5자 이상)')}
              className="w-full p-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <div className="flex justify-between items-center mt-1 text-[10px]">
              <span className={trimmed.length < 5 || trimmed.length > 200 ? 'text-rose-500' : 'text-slate-400'}>
                {trimmed.length}/200자
              </span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={submitting} className="px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold">{t('닫기')}</button>
            <button type="button" onClick={handleSubmit} disabled={!isValid || submitting} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1">
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
