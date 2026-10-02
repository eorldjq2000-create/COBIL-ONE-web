"use client";

import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { leavePromotionStatus, LeavePromotionParams } from '@/lib/hr/leavePromotion';

export default function LeavePromotionBadge(props: LeavePromotionParams) {
  const { t } = useLanguage();
  const status = leavePromotionStatus(props);

  if (!status) {
    return null;
  }

  const isUrgent = status.level === 'urgent';
  const tooltipText = t('근로기준법 61조에 따른 연차 사용 촉진 안내입니다 (법적 통보 대체 아님)');

  return (
    <span
      title={tooltipText}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-tight border ${
        isUrgent
          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 animate-pulse'
          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
      }`}
    >
      {isUrgent ? (
        <AlertTriangle className="w-3 h-3 text-rose-500 shrink-0" />
      ) : (
        <Clock className="w-3 h-3 text-amber-500 shrink-0" />
      )}
      <span>
        {isUrgent ? t('소멸 임박') : t('연차 사용 촉진')} (D-{status.daysLeft})
      </span>
    </span>
  );
}
