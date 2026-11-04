'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniSales() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex items-center justify-between pb-2 border-b border-white/5 text-[10px]">
        <span className="text-zinc-500">{t('landing2.mini.sales_doc')}</span>
        <span className="text-emerald-400 font-mono font-medium">{t('landing2.mini.sales_status')}</span>
      </div>
      <div className="mt-2.5 space-y-1.5">
        <div className="flex justify-between items-center">
          <span className="text-zinc-400 text-[10px]">{t('landing2.mini.sales_client')}</span>
          <span className="text-white font-medium">{t('landing2.mini.sales_client_sample')}</span>
        </div>
        <div className="flex justify-between items-baseline pt-1">
          <span className="text-zinc-400 text-[10px]">{t('landing2.mini.sales_total')}</span>
          <span className="font-mono text-sm font-bold text-purple-300">
            48,500,000 {t('landing2.currency_won')}
          </span>
        </div>
      </div>
    </div>
  );
}

export default MiniSales;
