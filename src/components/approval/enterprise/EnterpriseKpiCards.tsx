'use client';

import React from 'react';
import { FileCheck, CheckCircle2, XCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface EnterpriseKpiCardsProps {
  inProgressCount: number;
  completedCount: number;
  rejectedCount: number;
}

export default function EnterpriseKpiCards({
  inProgressCount,
  completedCount,
  rejectedCount
}: EnterpriseKpiCardsProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('진행 중 (IN_PROGRESS)')}</span>
          <span className="text-xl font-extrabold text-purple-600 dark:text-purple-400">{inProgressCount}{t('건')}</span>
        </div>
        <div className="p-3 bg-purple-50 dark:bg-purple-950/30 text-purple-600 rounded-xl">
          <FileCheck className="w-6 h-6" />
        </div>
      </div>

      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('최종 승인 (COMPLETED)')}</span>
          <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{completedCount}{t('건')}</span>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
          <CheckCircle2 className="w-6 h-6" />
        </div>
      </div>

      <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
        <div>
          <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('반려 (REJECTED)')}</span>
          <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{rejectedCount}{t('건')}</span>
        </div>
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
          <XCircle className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}
