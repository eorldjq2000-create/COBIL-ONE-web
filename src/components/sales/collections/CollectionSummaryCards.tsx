"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface CollectionSummaryCardsProps {
  clientReceivables: any[];
}

export default function CollectionSummaryCards({ clientReceivables }: CollectionSummaryCardsProps) {
  const { t, formatCurrency } = useLanguage();

  const totalSales = clientReceivables.reduce((sum, c) => sum + (c.totalSales || 0), 0);
  const totalCollected = clientReceivables.reduce((sum, c) => sum + (c.totalCollected || 0), 0);
  const totalReceivables = clientReceivables.reduce((sum, c) => sum + (c.receivable ?? 0), 0);
  const collectRate = totalSales > 0 ? Math.round((totalCollected / totalSales) * 100) : 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
        <div className="text-xs font-bold text-gray-400">{t('총 누적 매출액')}</div>
        <div className="text-2xl font-extrabold text-blue-600 mt-1">{formatCurrency(totalSales)}</div>
      </div>
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-gray-400">{t('총 누적 수금액')}</div>
          <span className="text-xs font-bold text-green-600">{t('수금율')}{collectRate}%</span>
        </div>
        <div className="text-2xl font-extrabold text-green-600 mt-1">{formatCurrency(totalCollected)}</div>
        <div className="w-full bg-gray-100 dark:bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
          <div className="bg-green-500 h-full rounded-full transition-all" style={{ width: `${Math.min(100, collectRate)}%` }} />
        </div>
      </div>
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
        <div className="text-xs font-bold text-gray-400">{t('총 잔여 미수금')}</div>
        <div className="text-2xl font-extrabold text-red-500 mt-1">{formatCurrency(totalReceivables)}</div>
      </div>
    </div>
  );
}
