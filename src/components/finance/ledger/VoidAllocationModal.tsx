"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, AlertTriangle } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';

interface VoidAllocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (allocationId: string, reason: string) => Promise<void>;
  loading: boolean;
}

export function VoidAllocationModal({
  isOpen,
  onClose,
  onSubmit,
  loading,
}: VoidAllocationModalProps) {
  const { t } = useLanguage();
  const [allocationId, setAllocationId] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocationId.trim()) {
      setErr(t('반제 ID를 입력하세요.'));
      return;
    }
    if (!reason.trim()) {
      setErr(t('해제 사유를 입력하세요.'));
      return;
    }
    setErr(null);
    try {
      await onSubmit(allocationId.trim(), reason.trim());
      setAllocationId('');
      setReason('');
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '해제 실패';
      setErr(msg);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <div className="flex items-center gap-2 text-rose-600 font-extrabold text-base">
              <AlertTriangle className="w-5 h-5" />
              <h3>{t('반제 연결 해제')}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {err && (
              <div className="p-3 bg-rose-50 text-rose-600 dark:bg-rose-950/40 rounded-xl font-bold">
                {err}
              </div>
            )}

            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                {t('반제 ID (예: AL_alloc-xxx_0)')}
              </label>
              <input
                type="text"
                value={allocationId}
                onChange={e => setAllocationId(e.target.value)}
                placeholder="AL_..."
                className="w-full px-3 py-2 rounded-xl border font-mono dark:bg-neutral-800 dark:border-neutral-700"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                {t('해제 사유 (필수)')}
              </label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder={t('반제를 해제하는 구체적인 사유를 입력하세요.')}
                rows={3}
                className="w-full px-3 py-2 rounded-xl border dark:bg-neutral-800 dark:border-neutral-700"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-neutral-600 hover:bg-neutral-100 rounded-xl"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={loading}
                className={`px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700
                  rounded-xl transition disabled:opacity-50`}
              >
                {loading ? t('해제 중...') : t('반제 해제')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
