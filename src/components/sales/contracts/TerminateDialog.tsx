"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import ModalPortal from '@/components/common/ModalPortal';
import { toKstDateString } from '@/lib/kst';
import { toast } from 'sonner';
import { terminateDateBounds, formatTemplate } from './contractScreens.logic';
import { newIdempotencyKey } from './convertModal.logic';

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
  onTerminated,
  onRefresh,
}: TerminateDialogProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const todayKst = toKstDateString();
  const bounds = terminateDateBounds(contract, todayKst);

  const [terminateDate, setTerminateDate] = useState<string>(todayKst);
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [dateError, setDateError] = useState<string | null>(null);

  // Idempotency-Key generated once per dialog open
  const idempKeyRef = useRef<string>('');

  useEffect(() => {
    if (isOpen) {
      idempKeyRef.current = newIdempotencyKey();
      setTerminateDate(todayKst);
      setReason('');
      setDateError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, todayKst]);

  if (!isOpen) return null;

  const handleDateChange = (val: string) => {
    setTerminateDate(val);
    if (!val || val < bounds.min || val > bounds.max) {
      setDateError(t('contract.screen.terminate_error_date_range'));
    } else {
      setDateError(null);
    }
  };

  const trimmedReason = reason.trim();
  const isDateValid = Boolean(terminateDate && terminateDate >= bounds.min && terminateDate <= bounds.max);
  const canConfirm = bounds.canTerminate && isDateValid && trimmedReason.length >= 1 && trimmedReason.length <= 200 && !isSubmitting;

  const handleConfirm = async () => {
    if (!canConfirm) return;

    try {
      setIsSubmitting(true);
      const res = await apiFetch(`/api/sales/contracts/${contract.id}/terminate`, {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempKeyRef.current,
        },
        body: JSON.stringify({
          terminated_on: terminateDate,
          reason: trimmedReason,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 || data.code === 'NOT_ACTIVE') {
        toast.error(t('contract.screen.terminate_error_not_active'));
        onClose();
        onRefresh?.();
        return;
      }

      if (!res.ok) {
        toast.error(data.error || t('contract.screen.terminate_error_generic'));
        return;
      }

      onTerminated(data);
      onClose();
    } catch {
      toast.error(t('contract.screen.terminate_error_generic'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-t-3xl md:rounded-3xl w-full max-w-lg p-6 shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex justify-between items-center border-b border-neutral-200 dark:border-neutral-800 pb-3">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              {formatTemplate(t('contract.screen.terminate_title'), { no: contract.contract_no || contract.id })}
            </h3>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="text-xs font-semibold text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              {t('contract.screen.terminate_btn_close')}
            </button>
          </div>
          <div className="space-y-4 text-xs">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-bold text-neutral-700 dark:text-neutral-300">
                  {t('contract.screen.terminate_label_date')}
                </label>
                <span className="text-[11px] text-neutral-400 font-mono">
                  {formatTemplate(t('contract.screen.terminate_date_hint'), { maxDate: bounds.max })}
                </span>
              </div>
              <input
                type="date"
                min={bounds.min}
                max={bounds.max}
                value={terminateDate}
                disabled={isSubmitting || !bounds.canTerminate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent text-neutral-900 dark:text-neutral-100 font-mono outline-none"
              />
              {dateError && (
                <p className="text-[11px] text-red-500 mt-1 font-semibold">{dateError}</p>
              )}
            </div>

            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                {t('contract.screen.terminate_label_reason')}
              </label>
              <textarea
                rows={3}
                maxLength={200}
                value={reason}
                disabled={isSubmitting}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('contract.screen.terminate_reason_placeholder')}
                className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent text-neutral-900 dark:text-neutral-100 outline-none resize-none"
              />
              <div className="text-right text-[10px] text-neutral-400">
                {reason.length} / 200
              </div>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-[11px] leading-relaxed">
              {t('contract.screen.terminate_warn')}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 transition"
            >
              {t('contract.screen.terminate_btn_cancel')}
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-40 transition"
            >
              {isSubmitting
                ? t('contract.screen.terminate_btn_processing')
                : t('contract.screen.terminate_btn_confirm')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
