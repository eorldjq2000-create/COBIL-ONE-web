'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniFinance() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 font-mono text-[11px] text-zinc-300">
      <div className="flex justify-between pb-2 border-b border-white/5 text-[10px] text-zinc-500 font-sans">
        <span>{t('landing2.mini.fin_debit')}</span>
        <span>{t('landing2.mini.fin_credit')}</span>
      </div>
      <div className="space-y-1.5 mt-2 text-[10px]">
        <div className="flex justify-between items-center text-zinc-300">
          <span>{t('landing2.mini.fin_acc1')}</span>
          <span className="text-white">12,000,000</span>
        </div>
        <div className="flex justify-between items-center text-zinc-400">
          <span>{t('landing2.mini.fin_acc2')}</span>
          <span className="text-purple-300">12,000,000</span>
        </div>
        <div className="pt-1 border-t border-white/5 flex justify-between text-emerald-400 font-sans text-[10px]">
          <span>{t('landing2.mini.fin_balanced')}</span>
          <span>OK</span>
        </div>
      </div>
    </div>
  );
}

export default MiniFinance;
