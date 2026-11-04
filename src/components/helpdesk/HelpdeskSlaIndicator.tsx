'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getSlaStatus } from '@/lib/helpdesk/slaCalculator';
import { formatKstShort } from './formatters';

interface Props {
  slaDue: string;
  resolvedAt?: string;
}

export default function HelpdeskSlaIndicator({ slaDue, resolvedAt }: Props) {
  const { t } = useLanguage();
  const status = getSlaStatus(slaDue, resolvedAt);
  const formattedDate = formatKstShort(slaDue);

  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-mono text-slate-700">
        {formattedDate}
      </span>
      <div>
        {status === 'MET' && (
          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-100 text-emerald-800">
            {t('SLA 준수')}
          </span>
        )}
        {status === 'ON_TRACK' && (
          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
            {t('정상')}
          </span>
        )}
        {status === 'APPROACHING' && (
          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-100 text-amber-800">
            {t('기한 임박')}
          </span>
        )}
        {status === 'BREACHED' && (
          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-rose-100 text-rose-800 animate-pulse">
            {t('SLA 초과')}
          </span>
        )}
      </div>
    </div>
  );
}
