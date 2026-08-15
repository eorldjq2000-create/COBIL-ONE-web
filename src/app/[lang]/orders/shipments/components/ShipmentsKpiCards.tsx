"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Shipment } from './types';

interface ShipmentsKpiCardsProps {
  shipments: Shipment[];
}

export function ShipmentsKpiCards({ shipments }: ShipmentsKpiCardsProps) {
  const { t } = useLanguage();

  const totalCount = shipments.length;
  const deliveredCount = shipments.filter((s) => s.status === 'DELIVERED').length;
  const inTransitCount = shipments.filter((s) => s.status !== 'DELIVERED').length;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('전사 출하 건수')}</span>
        <span className="text-2xl font-black text-blue-600">{totalCount} {t('건')}</span>
      </div>
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('배송 완료 건수')}</span>
        <span className="text-2xl font-black text-emerald-600">{deliveredCount} {t('건')}</span>
      </div>
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('배송 중 (In-Transit)')}</span>
        <span className="text-2xl font-black text-indigo-600">{inTransitCount} {t('건')}</span>
      </div>
    </div>
  );
}
