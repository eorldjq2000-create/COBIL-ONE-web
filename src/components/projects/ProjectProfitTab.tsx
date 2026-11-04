'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ProjectProfitability } from '@/lib/projects/projectTypes';
import { formatWon, formatSignedWon, formatPercent } from './projectFormatters';

interface ProjectProfitTabProps {
  profitability?: ProjectProfitability | null;
  orders: Array<{ id: string; order_number?: string; total_amount?: number; [key: string]: unknown }>;
}

export default function ProjectProfitTab({ profitability, orders }: ProjectProfitTabProps) {
  const { t } = useLanguage();

  const p = profitability || {
    budget: 0,
    revenue: 0,
    labor_cost: 0,
    direct_cost: 0,
    total_cost: 0,
    profit: 0,
    margin_rate: 0,
    budget_execution_rate: 0,
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
          <span className="text-neutral-500 text-xs block">{t('수주 매출액')}</span>
          <span className="text-lg font-bold text-neutral-900 dark:text-white font-mono mt-1 block">
            {formatWon(p.revenue)}
          </span>
          <span className="text-xs text-neutral-400 mt-0.5 block">{t('연결 수주')} {orders.length}{t('건')}</span>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
          <span className="text-neutral-500 text-xs block">{t('총 투입 원가')}</span>
          <span className="text-lg font-bold text-neutral-900 dark:text-white font-mono mt-1 block">
            {formatWon(p.total_cost)}
          </span>
          <span className="text-xs text-blue-600 dark:text-blue-400 font-mono mt-0.5 block">
            {t('예산 대비')} {formatPercent(p.budget_execution_rate)}
          </span>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
          <span className="text-neutral-500 text-xs block">{t('프로젝트 손익')}</span>
          <span className={`text-lg font-bold font-mono mt-1 block ${p.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatSignedWon(p.profit)}
          </span>
          <span className="text-xs text-neutral-400 mt-0.5 block">{t('매출 - 총원가')}</span>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs">
          <span className="text-neutral-500 text-xs block">{t('영업 이익률')}</span>
          <span className="text-lg font-bold text-neutral-900 dark:text-white font-mono mt-1 block">
            {formatPercent(p.margin_rate)}
          </span>
          <span className="text-xs text-neutral-400 mt-0.5 block">{t('손익 / 매출')}</span>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
          {t('원가 세부 구성')}
        </h3>
        <div className="space-y-2.5 text-xs font-mono">
          <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-800">
            <span className="font-sans text-neutral-600 dark:text-neutral-400">{t('WBS 공수 노무원가')}</span>
            <span className="font-semibold text-neutral-900 dark:text-white">{formatWon(p.labor_cost)}</span>
          </div>
          <div className="flex justify-between items-center py-1.5 border-b border-neutral-100 dark:border-neutral-800">
            <span className="font-sans text-neutral-600 dark:text-neutral-400">{t('전표 경비 및 직접비')}</span>
            <span className="font-semibold text-neutral-900 dark:text-white">{formatWon(p.direct_cost)}</span>
          </div>
          <div className="flex justify-between items-center py-2 font-bold text-sm bg-neutral-50 dark:bg-neutral-800/50 px-3 rounded-xl">
            <span className="font-sans text-neutral-900 dark:text-white">{t('원가 합계')}</span>
            <span className="text-neutral-900 dark:text-white">{formatWon(p.total_cost)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
