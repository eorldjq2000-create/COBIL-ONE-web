'use client';

import React from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, LockOpen, BarChart3 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { FiscalYearDoc } from './types';

interface YearCloseCompletedCardProps {
  year: number;
  doc: FiscalYearDoc | null | undefined;
  isMaster: boolean;
  onOpenReopenModal: () => void;
  showComparison: boolean;
  onToggleComparison: () => void;
}

export function YearCloseCompletedCard({
  year,
  doc,
  isMaster,
  onOpenReopenModal,
  showComparison,
  onToggleComparison,
}: YearCloseCompletedCardProps) {
  const { t } = useLanguage();
  const closedAt = doc?.closed_at || '';
  const closedBy = doc?.closed_by || '';

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-6 shadow-xs dark:border-emerald-900/60 dark:bg-emerald-950/20">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-emerald-100 p-2.5 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-emerald-900 dark:text-emerald-100">
              {year} {t('회계연도가 마감되었습니다.')}
            </h2>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-emerald-700 dark:text-emerald-300">
              {closedAt && (
                <span>
                  {t('마감 일시')}: {closedAt}
                </span>
              )}
              {closedBy && (
                <span>
                  {t('마감 담당자')}: {closedBy}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/finance/general-ledger?tab=statements"
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
          >
            <FileText className="h-4 w-4" />
            {t('재무제표 보기')}
          </Link>
          <button
            type="button"
            onClick={onToggleComparison}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
          >
            <BarChart3 className="h-4 w-4" />
            {showComparison ? t('재무제표 비교 접기') : t('12/31 vs 1/1 재무상태표 비교')}
          </button>
          <button
            type="button"
            onClick={onOpenReopenModal}
            disabled={!isMaster}
            title={!isMaster ? t('대표(master)만 결산 재오픈이 가능합니다.') : undefined}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
          >
            <LockOpen className="h-4 w-4" />
            {t('다시 열기(대표만)')}
          </button>
        </div>
      </div>
    </div>
  );
}
