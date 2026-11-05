"use client";

import React from 'react';
import { Truck, Plus } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';

export function ShipmentsHeader() {
  const { t } = useLanguage();
  const router = useLocalizedRouter();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm shrink-0">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-blue-600">
          <Truck className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('물류 & 배송 대시보드')}</h1>
          <p className="text-xs text-gray-400 mt-0.5">{t('전사 출하 지시 및 배송 이력 관리 대시보드')}</p>
        </div>
      </div>
      <button
        onClick={() => router.push('/orders/shipments/new')}
        className="flex items-center space-x-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md transition text-xs cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        <span>{t('신규 출고 지시')}</span>
      </button>
    </div>
  );
}
