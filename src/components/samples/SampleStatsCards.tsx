'use client';

import React from 'react';
import { Package, Truck, RotateCcw, Award } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleSummaryMetrics } from '@/lib/sales/samples/costs';

interface SampleStatsCardsProps {
  metrics: SampleSummaryMetrics;
}

export default function SampleStatsCards({ metrics }: SampleStatsCardsProps) {
  const { t } = useLanguage();
  const formatNum = (val: number) => new Intl.NumberFormat('ko-KR').format(val);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. 총 요청 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('전체')} {t('요청')}</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {formatNum(metrics.totalCount)}
            </span>
            <span className="text-xs text-neutral-500">{t('건')}</span>
          </div>
        </div>
        <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
          <Package className="w-5 h-5" />
        </div>
      </div>

      {/* 2. 발송 및 진행 중 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('출고')} / {t('진행')}</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {formatNum(metrics.shippedCount)}
            </span>
            <span className="text-xs text-neutral-500">{t('건')}</span>
            {metrics.overdueCount > 0 && (
              <span className="text-xs text-rose-500 font-medium">
                {t('초과')}: {formatNum(metrics.overdueCount)}
              </span>
            )}
          </div>
        </div>
        <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
          <Truck className="w-5 h-5" />
        </div>
      </div>

      {/* 3. 회수 완료 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('회수')}</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-purple-600 dark:text-purple-400">
              {formatNum(metrics.returnedCount)}
            </span>
            <span className="text-xs text-neutral-500">{t('건')}</span>
          </div>
        </div>
        <div className="w-10 h-10 rounded-lg bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400">
          <RotateCcw className="w-5 h-5" />
        </div>
      </div>

      {/* 4. 채택률 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('완료')}</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatNum(metrics.acceptanceRate)}%
            </span>
            <span className="text-xs text-neutral-500">
              ({formatNum(metrics.acceptedCount)}{t('건')} / {formatNum(metrics.acceptedCount + metrics.rejectedCount)}{t('건')})
            </span>
          </div>
        </div>
        <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
          <Award className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}
