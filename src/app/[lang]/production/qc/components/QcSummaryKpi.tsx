'use client';

import React from 'react';
import { CheckCircle2, XCircle, FileText } from 'lucide-react';

interface QcSummaryKpiProps {
  pendingCountTotal: number;
  passCountTotal: number;
  failCountTotal: number;
  t: (key: string) => string;
}

export function QcSummaryKpi({
  pendingCountTotal,
  passCountTotal,
  failCountTotal,
  t
}: QcSummaryKpiProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('검사 대기')}</span>
          <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{pendingCountTotal}{t('건')}</span>
        </div>
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-600 rounded-xl">
          <FileText className="w-6 h-6" />
        </div>
      </div>

      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('합격 (PASS)')}</span>
          <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{passCountTotal}{t('건')}</span>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
          <CheckCircle2 className="w-6 h-6" />
        </div>
      </div>

      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('불량/격리 (FAIL)')}</span>
          <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{failCountTotal}{t('건')}</span>
        </div>
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
          <XCircle className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}
