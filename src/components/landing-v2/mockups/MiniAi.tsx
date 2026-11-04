'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniAi() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex items-center justify-between pb-2 border-b border-white/5 text-[10px]">
        <div className="flex items-center gap-1.5 text-purple-400 font-medium">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t('landing2.mini.ai_insight_title')}</span>
        </div>
        <span className="text-[9px] text-zinc-500 font-mono">GPT-4o</span>
      </div>
      <div className="mt-2.5 space-y-2">
        <p className="text-[10px] text-zinc-300 leading-snug">
          {t('landing2.mini.ai_insight_text')}
        </p>
        <div className="h-6 w-full flex items-end gap-1.5 pt-1">
          <div className="flex-1 bg-purple-500/20 rounded-t h-[30%]" />
          <div className="flex-1 bg-purple-500/30 rounded-t h-[45%]" />
          <div className="flex-1 bg-purple-500/40 rounded-t h-[60%]" />
          <div className="flex-1 bg-purple-500/60 rounded-t h-[75%]" />
          <div className="flex-1 bg-purple-500 rounded-t h-[100%] shadow-[0_0_8px_rgba(123,57,252,0.5)]" />
        </div>
      </div>
    </div>
  );
}

export default MiniAi;
