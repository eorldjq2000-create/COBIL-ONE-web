'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EcoStatus } from '@/lib/production/ecos/types';

export default function EcoStatusBadge({ status }: { status: EcoStatus }) {
  const { t } = useLanguage();

  if (status === 'DRAFT') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
        {t('작성 중')}
      </span>
    );
  }

  if (status === 'REVIEW') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 animate-pulse">
        {t('결재 검토 중')}
      </span>
    );
  }

  if (status === 'APPROVED') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
        {t('승인 완료')}
      </span>
    );
  }

  if (status === 'EFFECTIVE') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
        {t('적용 완료')}
      </span>
    );
  }

  return (
    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300">
      {t('반려됨')}
    </span>
  );
}
