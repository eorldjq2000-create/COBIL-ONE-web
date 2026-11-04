'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniHr() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex justify-between pb-2 border-b border-white/5 text-[10px] text-zinc-500">
        <span>{t('landing2.mini.hr_title')}</span>
        <span className="text-emerald-400 font-mono">D-3</span>
      </div>
      <div className="mt-2 space-y-1.5 text-[10px]">
        <div className="flex justify-between text-zinc-400">
          <span>{t('landing2.mini.hr_staff')}</span>
          <span className="font-mono text-white">48 {t('landing2.mini.hr_persons')}</span>
        </div>
        <div className="flex justify-between text-zinc-400">
          <span>{t('landing2.mini.hr_tax')}</span>
          <span className="text-purple-300 font-mono">Auto Calc</span>
        </div>
        <div className="pt-1 flex items-center justify-between text-xs font-semibold text-white">
          <span>{t('landing2.mini.hr_net')}</span>
          <span className="text-cyan-400 font-mono">184,200,000 {t('landing2.currency_won')}</span>
        </div>
      </div>
    </div>
  );
}

export default MiniHr;
