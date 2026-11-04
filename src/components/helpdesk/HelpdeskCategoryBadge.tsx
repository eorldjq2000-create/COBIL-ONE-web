'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { HelpdeskCategory } from '@/lib/helpdesk/types';

interface Props {
  category: HelpdeskCategory;
}

export default function HelpdeskCategoryBadge({ category }: Props) {
  const { t } = useLanguage();

  switch (category) {
    case 'IT_EQUIPMENT':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-cyan-50 text-cyan-700 border border-cyan-200">
          {t('IT 장비/PC')}
        </span>
      );
    case 'SOFTWARE':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
          {t('소프트웨어/계정')}
        </span>
      );
    case 'FACILITY':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
          {t('시설/총무')}
        </span>
      );
    case 'HR':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          {t('인사/노무')}
        </span>
      );
    case 'GENERAL':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-slate-50 text-slate-700 border border-slate-200">
          {t('일반 문의')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs bg-slate-50 text-slate-600">
          {category}
        </span>
      );
  }
}
