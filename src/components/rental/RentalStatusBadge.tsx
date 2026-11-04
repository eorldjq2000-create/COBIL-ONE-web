import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { RentalStatus } from '@/lib/rental/types';

interface Props {
  status: RentalStatus;
}

export function RentalStatusBadge({ status }: Props) {
  const { t } = useLanguage();

  switch (status) {
    case 'DRAFT':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300">
          {t('초안')}
        </span>
      );
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300">
          {t('운용중')}
        </span>
      );
    case 'RETURN_REQUESTED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
          {t('회수요청')}
        </span>
      );
    case 'RETURNED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300">
          {t('회수완료')}
        </span>
      );
    case 'TERMINATED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300">
          {t('해지')}
        </span>
      );
    default:
      return null;
  }
}
