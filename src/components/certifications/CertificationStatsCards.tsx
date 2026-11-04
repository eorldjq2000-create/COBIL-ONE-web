"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShieldCheck, Clock, FileCheck, AlertTriangle } from 'lucide-react';
import type { CertificationWithUrgency } from './types';

interface CertificationStatsCardsProps {
  certifications: CertificationWithUrgency[];
}

export function CertificationStatsCards({ certifications }: CertificationStatsCardsProps) {
  const { t } = useLanguage();

  const totalCount = certifications.length;
  const dueSoonCount = certifications.filter((c) => {
    const u = c.urgencyInfo?.urgency;
    return u === 'EXPIRE_D30' || u === 'EXPIRE_D60';
  }).length;
  const surveillanceCount = certifications.filter((c) => {
    const u = c.urgencyInfo?.urgency;
    return u === 'SURVEILLANCE_D30' || u === 'SURVEILLANCE_D60';
  }).length;
  const expiredCount = certifications.filter((c) => c.status === 'EXPIRED' || c.urgencyInfo?.isExpired).length;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl">
        <div className="flex items-center gap-1.5 text-neutral-500 text-xs">
          <ShieldCheck className="w-4 h-4 text-indigo-500" />
          <span>{t('총 인증 건수')}</span>
        </div>
        <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">{totalCount}</p>
      </div>
      <div className="p-3 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl">
        <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 text-xs">
          <Clock className="w-4 h-4" />
          <span>{t('만료 임박 (D-60 이내)')}</span>
        </div>
        <p className="text-xl font-bold mt-1 text-amber-600 dark:text-amber-400">{dueSoonCount}</p>
      </div>
      <div className="p-3 bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/40 rounded-xl">
        <div className="flex items-center gap-1.5 text-orange-700 dark:text-orange-300 text-xs">
          <FileCheck className="w-4 h-4" />
          <span>{t('사후심사 대상')}</span>
        </div>
        <p className="text-xl font-bold mt-1 text-orange-600 dark:text-orange-400">{surveillanceCount}</p>
      </div>
      <div className="p-3 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 rounded-xl">
        <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 text-xs">
          <AlertTriangle className="w-4 h-4" />
          <span>{t('기간 만료')}</span>
        </div>
        <p className="text-xl font-bold mt-1 text-rose-600 dark:text-rose-400">{expiredCount}</p>
      </div>
    </div>
  );
}
