'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShieldAlert, AlertTriangle, Calendar, FileCheck2 } from 'lucide-react';
import type { EhsSummary } from '@/lib/ehs/types';

interface EhsSummaryBannerProps {
  summary: EhsSummary | null;
  loading?: boolean;
}

export default function EhsSummaryBanner({ summary, loading }: EhsSummaryBannerProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="w-full p-4 rounded-xl border border-border bg-card animate-pulse text-muted-foreground text-sm">
        {t('안전보건 현황을 불러오는 중입니다...')}
      </div>
    );
  }

  const total = summary?.totalRiskAssessments ?? 0;
  const pending = summary?.pendingCountermeasures ?? 0;
  const reassess = summary?.nextReassessmentMonth ?? '-';
  const review = summary?.halfYearReviewStatus ?? '-';

  return (
    <div className="w-full space-y-3">
      {/* Wireframe Bar */}
      <div className="w-full px-4 py-3 rounded-xl bg-slate-900 text-slate-100 dark:bg-slate-800 border border-slate-700/60 shadow-sm flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <ShieldAlert className="w-4 h-4" />
            <span>{t('위험성 평가')}</span>
            <strong className="text-white">{total}</strong>
            <span>{t('건')}</span>
          </span>
          <span className="text-slate-500">·</span>
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <AlertTriangle className="w-4 h-4" />
            <span>{t('대책 미완료')}</span>
            <strong className="text-white">{pending}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span className="inline-flex items-center gap-1.5 text-blue-300">
            <Calendar className="w-4 h-4" />
            <span>{t('다음 재평가')}</span>
            <strong className="text-white">{reassess}</strong>
          </span>
          <span className="text-slate-500">·</span>
          <span className="inline-flex items-center gap-1.5 text-purple-300">
            <FileCheck2 className="w-4 h-4" />
            <span>{t('반기 점검')}</span>
            <strong className="text-white">{review}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
