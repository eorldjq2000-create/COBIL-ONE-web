'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CheckCircle2, AlertTriangle, X, FileSpreadsheet } from 'lucide-react';

export interface BankUploadResultData {
  newCount: number;
  skippedCount: number;
  invalidDateCount: number;
  duplicateOccurrenceCount: number;
  failedRows: Array<{ rowNumber: number; reason: string }>;
}

interface BankUploadResultProps {
  result: BankUploadResultData;
  onClose: () => void;
}

export default function BankUploadResult({ result, onClose }: BankUploadResultProps) {
  const { t } = useLanguage();
  const hasErrors = result.failedRows && result.failedRows.length > 0;

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h3 className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
            {t('은행 명세서 업로드 처리 결과')}
          </h3>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400"
          aria-label={t('닫기')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl">
          <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t('신규 적재')}
          </div>
          <div className="text-xl font-bold text-emerald-800 dark:text-emerald-300 mt-1">
            {result.newCount}
            <span className="text-xs font-normal ml-0.5">{t('건')}</span>
          </div>
        </div>

        <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700 rounded-xl">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold">{t('기존 거래 건너뜀')}</div>
          <div className="text-xl font-bold text-neutral-800 dark:text-neutral-200 mt-1">
            {result.skippedCount}
            <span className="text-xs font-normal ml-0.5">{t('건')}</span>
          </div>
        </div>

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl">
          <div className="text-amber-700 dark:text-amber-400 flex items-center gap-1 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('날짜 형식 오류')}
          </div>
          <div className="text-xl font-bold text-amber-800 dark:text-amber-300 mt-1">
            {result.invalidDateCount}
            <span className="text-xs font-normal ml-0.5">{t('건')}</span>
          </div>
        </div>

        <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl">
          <div className="text-blue-700 dark:text-blue-400 font-semibold">{t('파일 내 동일 거래')}</div>
          <div className="text-xl font-bold text-blue-800 dark:text-blue-300 mt-1">
            {result.duplicateOccurrenceCount}
            <span className="text-xs font-normal ml-0.5">{t('건')}</span>
          </div>
        </div>
      </div>

      {hasErrors && (
        <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <div className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('처리 제외된 오류 행 목록')} ({result.failedRows.length}{t('건')})
          </div>
          <div
            className="max-h-40 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 rounded-xl p-2 text-xs"
          >
            {result.failedRows.map((err, idx) => (
              <div key={idx} className="py-1.5 px-2 flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                  {err.rowNumber}{t('행')}
                </span>
                <span>{err.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
