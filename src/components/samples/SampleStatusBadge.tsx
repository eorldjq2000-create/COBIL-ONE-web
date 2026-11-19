'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleStatus, SampleResult } from '@/lib/sales/samples/types';

interface SampleStatusBadgeProps {
  status: SampleStatus;
  result?: SampleResult;
}

export default function SampleStatusBadge({ status, result }: SampleStatusBadgeProps) {
  const { t } = useLanguage();

  if (status === 'DRAFT') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
        {t('작성')}
      </span>
    );
  }

  if (status === 'REQUESTED') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800">
        {t('요청')}
      </span>
    );
  }

  if (status === 'SHIPPED') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800">
        {t('출고')}
      </span>
    );
  }

  if (status === 'RETURNED') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-400 dark:border-purple-800">
        {t('회수')}
      </span>
    );
  }

  if (status === 'CLOSED') {
    if (result === 'ACCEPTED') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
          {t('완료')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
        {t('종료')}
      </span>
    );
  }

  return null;
}
