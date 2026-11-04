'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, Truck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniScm() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex items-center justify-between pb-2 border-b border-white/5 text-[10px] text-zinc-500">
        <span>{t('landing2.mini.scm_title')}</span>
        <span className="text-cyan-400 font-mono">PO-2026-88</span>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-center">
        <div className="flex flex-col items-center gap-1">
          <div className="w-6 h-6 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
          <span className="text-[10px] text-zinc-400">{t('landing2.mini.scm_step1')}</span>
        </div>
        <ArrowRight className="w-3 h-3 text-zinc-600" />
        <div className="flex flex-col items-center gap-1">
          <div className="w-6 h-6 rounded-md bg-cyan-500/20 text-cyan-400 flex items-center justify-center animate-pulse">
            <Truck className="w-3.5 h-3.5" />
          </div>
          <span className="text-[10px] text-cyan-300 font-medium">{t('landing2.mini.scm_step2')}</span>
        </div>
        <ArrowRight className="w-3 h-3 text-zinc-600" />
        <div className="flex flex-col items-center gap-1 opacity-50">
          <div className="w-6 h-6 rounded-md bg-white/10 text-zinc-400 flex items-center justify-center">
            <span className="font-mono text-[10px]">3</span>
          </div>
          <span className="text-[10px] text-zinc-500">{t('landing2.mini.scm_step3')}</span>
        </div>
      </div>
    </div>
  );
}

export default MiniScm;
