"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { CertificationStatus, CertificationUrgency } from './types';

interface CertificationStatusBadgeProps {
  status: CertificationStatus;
}

export function CertificationStatusBadge({ status }: CertificationStatusBadgeProps) {
  const { t } = useLanguage();

  switch (status) {
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {t('인증 유효')}
        </span>
      );
    case 'AUDIT_PENDING':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {t('심사 준비중')}
        </span>
      );
    case 'SUSPENDED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
          {t('효력 정지')}
        </span>
      );
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300">
          {t('기간 만료')}
        </span>
      );
    case 'REVOKED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-200 text-red-900 dark:bg-red-950/60 dark:text-red-300">
          {t('인증 취소')}
        </span>
      );
    case 'CANCELLED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-zinc-100 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-400">
          {t('폐기됨')}
        </span>
      );
    case 'DRAFT':
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
          {t('작성 중')}
        </span>
      );
  }
}

interface UrgencyBadgeProps {
  urgency?: CertificationUrgency;
  daysUntilExpires?: number;
  daysUntilSurveillance?: number | null;
}

export function UrgencyBadge({
  urgency,
  daysUntilExpires,
  daysUntilSurveillance,
}: UrgencyBadgeProps) {
  const { t } = useLanguage();

  if (!urgency || urgency === 'NORMAL') {
    return null;
  }

  if (urgency === 'EXPIRED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-600 text-white animate-pulse">
        {t('만료됨')}
      </span>
    );
  }

  if (urgency === 'EXPIRE_D30') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
        {t('만료 임박')} {typeof daysUntilExpires === 'number' ? `(D-${daysUntilExpires})` : ''}
      </span>
    );
  }

  if (urgency === 'EXPIRE_D60') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
        {t('만료 예정')} {typeof daysUntilExpires === 'number' ? `(D-${daysUntilExpires})` : ''}
      </span>
    );
  }

  if (urgency === 'SURVEILLANCE_D30') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 border border-orange-300 dark:border-orange-800">
        {t('사후심사 임박')} {typeof daysUntilSurveillance === 'number' ? `(D-${daysUntilSurveillance})` : ''}
      </span>
    );
  }

  if (urgency === 'SURVEILLANCE_D60') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300 border border-yellow-300 dark:border-yellow-800">
        {t('사후심사 예정')} {typeof daysUntilSurveillance === 'number' ? `(D-${daysUntilSurveillance})` : ''}
      </span>
    );
  }

  return null;
}
