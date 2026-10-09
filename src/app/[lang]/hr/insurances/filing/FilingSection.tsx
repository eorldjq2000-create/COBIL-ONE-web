'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import type { UseFilingBatchesReturn } from '@/hooks/hr/useFilingBatches';
import { summarizeInProgress } from './filingBatch.logic';
import FilingGuideCard from './FilingGuideCard';
import FilingBatchList from './FilingBatchList';

interface FilingSectionProps {
  profile: HrFilingProfile | null;
  batches: UseFilingBatchesReturn;
}

export default function FilingSection({ profile, batches }: FilingSectionProps) {
  const { t } = useLanguage();
  const [listOpen, setListOpen] = useState(false);

  const hasProfile = Boolean(profile?.business_reg_no?.trim() && profile?.insurance_site_no?.trim());
  const inProgressSummary = summarizeInProgress(batches.items);
  const inProgressCount = inProgressSummary.draft + inProgressSummary.generated;

  return (
    <div className="space-y-4">
      <FilingGuideCard />

      <div className="p-4 sm:p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
        {!hasProfile ? (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 rounded-xl text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {t('사업장 정보를 먼저 입력하세요')}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-emerald-500 font-bold">✓</span>
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                {t('사업장 정보')}: {profile?.business_reg_no}
              </span>
              <span className="text-neutral-300 dark:text-neutral-700">/</span>
              <span className="text-neutral-600 dark:text-neutral-400">
                {t('사업장관리번호')}: {profile?.insurance_site_no}
              </span>
            </div>
          </div>
        )}

        {inProgressCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {t('진행 중 신고 묶음 {n}개 (작성중 {a} · 파일 만듦 {b})')
                .replace('{n}', String(inProgressCount))
                .replace('{a}', String(inProgressSummary.draft))
                .replace('{b}', String(inProgressSummary.generated))}
            </span>
            <button
              type="button"
              onClick={() => setListOpen((prev) => !prev)}
              className="min-h-[44px] text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center px-2"
            >
              {listOpen ? t('묶음 접기') : t('묶음 보기')}
            </button>
          </div>
        ) : batches.items.length > 0 ? (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setListOpen((prev) => !prev)}
              className="min-h-[44px] text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center px-2"
            >
              {listOpen ? t('묶음 접기') : t('묶음 보기')}
            </button>
          </div>
        ) : null}

        {listOpen && (
          <FilingBatchList
            items={batches.items}
            truncated={batches.truncated}
            loading={batches.loading}
            error={batches.error}
            filter={batches.filter}
            onFilterChange={batches.setFilter}
            onRetry={batches.reload}
          />
        )}
      </div>
    </div>
  );
}
