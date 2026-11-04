'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { PortalOrderStage } from '@/lib/portal/client/types';

interface Props {
  stage?: PortalOrderStage | string;
}

export function OrderStatusBadge({ stage }: Props) {
  const { t } = useLanguage();

  switch (stage) {
    case 'RECEIVED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
          {t('접수')}
        </span>
      );
    case 'APPROVED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
          {t('승인')}
        </span>
      );
    case 'PARTIAL':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          {t('부분출하')}
        </span>
      );
    case 'SHIPPED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
          {t('출하완료')}
        </span>
      );
    case 'DELIVERED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {t('배송완료')}
        </span>
      );
    case 'REJECTED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
          {t('반려')}
        </span>
      );
    case 'CANCELED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300">
          {t('취소')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400">
          {t('확인중')}
        </span>
      );
  }
}
