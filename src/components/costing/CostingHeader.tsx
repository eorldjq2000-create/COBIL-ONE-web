'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export type CostingTab = 'settings' | 'standard' | 'actual';

interface CostingHeaderProps {
  activeTab: CostingTab;
  onTabChange: (tab: CostingTab) => void;
}

export function CostingHeader({ activeTab, onTabChange }: CostingHeaderProps) {
  const { t } = useLanguage();

  return (
    <div className="mb-6 border-b pb-4 dark:border-slate-800">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('원가 관리')}
          </h1>
          <p className="text-sm text-slate-500">
            {t('표준원가 설정, BOM 재귀 원가 계산 및 월별 실제원가 차이분석')}
          </p>
        </div>

        <div className="flex space-x-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => onTabChange('settings')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'settings'
                ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t('설정')}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('standard')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'standard'
                ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t('표준원가')}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('actual')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === 'actual'
                ? 'bg-white text-slate-900 shadow dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t('월 실적')}
          </button>
        </div>
      </div>
    </div>
  );
}
