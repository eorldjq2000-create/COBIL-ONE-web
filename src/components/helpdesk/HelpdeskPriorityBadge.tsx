'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { HelpdeskPriority } from '@/lib/helpdesk/types';

interface Props {
  priority: HelpdeskPriority;
}

export default function HelpdeskPriorityBadge({ priority }: Props) {
  const { t } = useLanguage();

  switch (priority) {
    case 'URGENT':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-rose-100 text-rose-700 border border-rose-200">
          {t('긴급')}
        </span>
      );
    case 'HIGH':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-700 border border-orange-200">
          {t('높음')}
        </span>
      );
    case 'NORMAL':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-sky-100 text-sky-700 border border-sky-200">
          {t('보통')}
        </span>
      );
    case 'LOW':
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
          {t('낮음')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs bg-slate-100 text-slate-600">
          {priority}
        </span>
      );
  }
}
