"use client";

import React from 'react';
import { FileText } from "lucide-react";
import { useLanguage } from '@/contexts/LanguageContext';

interface ApprovalKpiCardsProps {
  counts: {
    pending: number;
    my_progress: number;
    processed: number;
    all_docs: number;
  };
}

export function ApprovalKpiCards({ counts }: ApprovalKpiCardsProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-xl">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('app.kpiPending') || "결재 대기 문서"}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {counts.pending}{t('wh.unitCount') || "건"}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('app.kpiMyProgress') || "내가 상신한 기안 (진행)"}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {counts.my_progress}{t('wh.unitCount') || "건"}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-green-50 dark:bg-green-900/30 text-green-600 rounded-xl">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('app.kpiProcessed') || "내가 처리한 결재"}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {counts.processed}{t('wh.unitCount') || "건"}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('app.kpiAllDocs') || "전체 문서함"}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {counts.all_docs}{t('wh.unitCount') || "건"}
          </p>
        </div>
      </div>
    </div>
  );
}
