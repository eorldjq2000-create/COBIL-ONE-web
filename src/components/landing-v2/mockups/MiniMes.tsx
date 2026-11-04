'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniMes() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex items-center justify-between pb-2 border-b border-white/5 text-[10px]">
        <span className="text-zinc-500">{t('landing2.mini.mes_line')}</span>
        <span className="text-emerald-400 font-mono font-medium">96.8%</span>
      </div>
      <div className="mt-2.5 space-y-2">
        <div className="flex justify-between text-[10px] text-zinc-400">
          <span>{t('landing2.mini.mes_prod')}</span>
          <span className="font-mono text-white">480 / 500</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full w-[96%]" />
        </div>
        <div className="pt-1 flex items-center justify-between text-[10px] text-zinc-500">
          <span>{t('landing2.mini.mes_bom')}</span>
          <span className="text-purple-400 font-mono">14 parts OK</span>
        </div>
      </div>
    </div>
  );
}

export default MiniMes;
