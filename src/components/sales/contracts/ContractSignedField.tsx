"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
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
  initialSignedOn,
  lastRecordedBy,
  lastRecordedAt,
  canWrite = true,
}: ContractSignedFieldProps) {
  const { t } = useLanguage();
  const [dateValue, setDateValue] = useState<string>(initialSignedOn || '');
  const todayKst = toKstDateString();
  const bounds = signedDateBounds(todayKst);

  useEffect(() => {
    setDateValue(initialSignedOn || '');
  }, [initialSignedOn]);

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
          disabled
          className="px-3 py-1.5 text-xs font-mono rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 outline-none cursor-not-allowed"
        />

        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              className="px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed"
            >
              {t('서명일자 기록 기능은 준비 중입니다.')}
            </button>
          </div>
        )}
      </div>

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
