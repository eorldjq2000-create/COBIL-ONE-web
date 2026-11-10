"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Shipment } from './types';
import { kpiCounts } from './shipmentRowActions.logic';

interface ShipmentsKpiCardsProps {
  shipments: Shipment[];
}

const CARD_CLS = 'bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm';

export function ShipmentsKpiCards({ shipments }: ShipmentsKpiCardsProps) {
  const { t } = useLanguage();
  const normalized = shipments.map((s: any) => ({
    ...s,
    status: ['PLANNED', 'INSTRUCTED', 'PICKED'].includes(s?.status) ? 'READY' : s?.status,
  }));
  const { ready, shipped, delivered } = kpiCounts(normalized);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className={CARD_CLS}>
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('출하 준비')}</span>
        <span className="text-2xl font-black text-indigo-600">{ready} {t('건')}</span>
      </div>
      <div className={CARD_CLS}>
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('출하 완료')}</span>
        <span className="text-2xl font-black text-emerald-600">{shipped} {t('건')}</span>
      </div>
      <div className={CARD_CLS}>
        <span className="text-xs text-neutral-400 font-bold block mb-1">{t('배송 완료')}</span>
        <span className="text-2xl font-black text-teal-600">{delivered} {t('건')}</span>
      </div>
    </div>
  );
}
