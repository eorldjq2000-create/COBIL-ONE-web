'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ServiceTicketStatus } from '@/lib/service/types';

interface ServiceStatusBadgeProps {
  status: ServiceTicketStatus;
}

export default function ServiceStatusBadge({ status }: ServiceStatusBadgeProps) {
  const { t } = useLanguage();

  switch (status) {
    case 'RECEIVED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          {t('접수')}
        </span>
      );
    case 'ASSIGNED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          {t('배정')}
        </span>
      );
    case 'IN_REPAIR':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          {t('수리 중')}
        </span>
      );
    case 'DONE':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          {t('완료')}
        </span>
      );
    case 'CLOSED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
          {t('종결')}
        </span>
      );
    case 'CANCELLED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          {t('취소')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200">
          {t('미지정')}
        </span>
      );
  }
}
