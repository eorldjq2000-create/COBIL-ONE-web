import React from 'react';
import Link from 'next/link';
import { TrendingUp, FileText, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface MobileFinanceKpiCardsProps {
  accumRevenue: number;
  netIncome: number;
  lang: string;
}

export function MobileFinanceKpiCards({
  accumRevenue,
  netIncome,
  lang
}: MobileFinanceKpiCardsProps) {
  const { t } = useLanguage();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">재무 현황</h2>
        <Link href={`/${lang}/finance`} prefetch={false} className="text-xs font-bold text-blue-600 flex items-center">
          전체보기 <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-semibold">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>당월 매출</span>
          </div>
          <p className="text-lg font-black text-neutral-900 dark:text-white">
            {accumRevenue.toLocaleString()}{t('원')}
          </p>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-1">
          <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-semibold">
            <FileText className="w-4 h-4 text-blue-500" />
            <span>순이익</span>
          </div>
          <p className="text-lg font-black text-neutral-900 dark:text-white">
            {netIncome.toLocaleString()}{t('원')}
          </p>
        </div>
      </div>
    </div>
  );
}
