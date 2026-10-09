"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';
import { signedDateBounds, formatTemplate } from './contractScreens.logic';

export interface ContractSignedFieldProps {
  contractId: string;
  initialSignedOn: string | null;
  lastRecordedBy?: string | null;
  lastRecordedAt?: string | null;
  canWrite?: boolean;
  onSuccess?: (newSignedOn: string | null) => void;
}

export default function ContractSignedField({
  contractId,
  initialSignedOn,
  lastRecordedBy,
  lastRecordedAt,
  canWrite = true,
  onSuccess,
}: ContractSignedFieldProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [dateValue, setDateValue] = useState<string>(initialSignedOn || '');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayKst = toKstDateString();
  const bounds = signedDateBounds(todayKst);

  useEffect(() => {
    setDateValue(initialSignedOn || '');
    setErrorMsg(null);
  }, [initialSignedOn]);

  const handleDateChange = (val: string) => {
    setDateValue(val);
    if (val && val > bounds.max) {
      setErrorMsg(t('contract.screen.signed_error_future'));
    } else {
      setErrorMsg(null);
    }
  };

  const handleSave = async () => {
    if (!dateValue) return;
    if (dateValue > bounds.max) {
      setErrorMsg(t('contract.screen.signed_error_future'));
      return;
    }

    try {
      setIsSaving(true);
      const res = await apiFetch(`/api/sales/contracts/${contractId}/signed`, {
        method: 'PATCH',
        body: JSON.stringify({ signed_on: dateValue }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast.error(data.error || t('contract.screen.signed_error_future'));
        return;
      }

      toast.success(t('contract.screen.signed_toast_saved'));
      onSuccess?.(dateValue);
    } catch {
      toast.error(t('contract.screen.signed_error_future'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    try {
      setIsSaving(true);
      const res = await apiFetch(`/api/sales/contracts/${contractId}/signed`, {
        method: 'PATCH',
        body: JSON.stringify({ signed_on: null }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast.error(data.error || t('contract.screen.error_load'));
        return;
      }

      toast.success(t('contract.screen.signed_toast_cleared'));
      setDateValue('');
      setErrorMsg(null);
      onSuccess?.(null);
    } catch {
      toast.error(t('contract.screen.error_load'));
    } finally {
      setIsSaving(false);
    }
  };

  const isFuture = Boolean(dateValue && dateValue > bounds.max);

  return (
    <div className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 my-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 shrink-0">
          {t('contract.screen.signed_label')}
        </label>
        <input
          type="date"
          max={bounds.max}
          value={dateValue}
          disabled={!canWrite || isSaving}
          onChange={(e) => handleDateChange(e.target.value)}
          className="px-3 py-1.5 text-xs font-mono rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none"
        />

        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving || !dateValue || isFuture}
              onClick={handleSave}
              className="px-3 py-1.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition"
            >
              {t('contract.screen.signed_save')}
            </button>
            {initialSignedOn && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleClear}
                className="px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition"
              >
                {t('contract.screen.signed_clear')}
              </button>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="text-xs text-red-500 font-semibold mt-1.5">
          {errorMsg}
        </p>
      )}

      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-2">
        {t('contract.screen.signed_notice')}
      </p>

      {(lastRecordedBy || lastRecordedAt) && (
        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1">
          {formatTemplate(t('contract.screen.signed_last_recorded'), {
            by: lastRecordedBy || '',
            at: lastRecordedAt || '',
          })}
        </p>
      )}
    </div>
  );
}
