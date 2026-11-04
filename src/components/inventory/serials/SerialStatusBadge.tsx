"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SerialStatus } from './types';

interface SerialStatusBadgeProps {
  status: SerialStatus | string;
}

export function SerialStatusBadge({ status }: SerialStatusBadgeProps) {
  const { t } = useLanguage();

  if (status === 'IN') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        {t('입고')}
      </span>
    );
  }

  if (status === 'SHIPPED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
        {t('출하')}
      </span>
    );
  }

  if (status === 'RETURNED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
        {t('반품')}
      </span>
    );
  }

  if (status === 'OUT') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
        {t('출고')}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
      {t('폐기')}
    </span>
  );
}
