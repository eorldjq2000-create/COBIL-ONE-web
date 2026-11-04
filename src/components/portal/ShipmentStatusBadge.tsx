'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface Props {
  status?: string;
}

export function ShipmentStatusBadge({ status }: Props) {
  const { t } = useLanguage();

  switch (status) {
    case 'DELIVERED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {t('배송완료')}
        </span>
      );
    case 'SHIPPED':
    case 'IN_TRANSIT':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
          {t('배송중')}
        </span>
      );
    case 'PREPARING':
    case 'PENDING':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          {t('출하준비')}
        </span>
      );
    case 'CANCELLED':
    case 'CANCELED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300">
          {t('출하취소')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
          {t('처리중')}
        </span>
      );
  }
}
