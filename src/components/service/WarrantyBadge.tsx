'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { WarrantyStatus } from '@/lib/service/types';

interface WarrantyBadgeProps {
  status: WarrantyStatus;
}

export default function WarrantyBadge({ status }: WarrantyBadgeProps) {
  const { t } = useLanguage();

  if (status === 'IN') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        {t('보증 중')}
      </span>
    );
  }

  if (status === 'OUT') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
        {t('보증 만료')}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
      {t('확인 필요')}
    </span>
  );
}
