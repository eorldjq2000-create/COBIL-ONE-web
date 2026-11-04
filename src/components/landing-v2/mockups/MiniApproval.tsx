'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniApproval() {
  const { t } = useLanguage();

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 text-[11px] text-zinc-300">
      <div className="flex justify-between pb-2 border-b border-white/5 text-[10px] text-zinc-500">
        <span>{t('landing2.mini.appr_doc')}</span>
        <span className="text-zinc-400 font-mono">#APP-1029</span>
      </div>
      <div className="mt-2.5 flex items-center justify-around">
        <div className="flex flex-col items-center">
          <span className="text-[9px] text-zinc-500 mb-1">{t('landing2.mini.appr_role_drafter')}</span>
          <div className="w-10 h-10 rounded-full border border-zinc-700 flex items-center justify-center text-[10px] text-zinc-400">
            {t('landing2.mini.appr_stamp_draft')}
          </div>
        </div>
        <div className="h-6 w-px bg-white/10" />
        <div className="flex flex-col items-center">
          <span className="text-[9px] text-purple-400 mb-1 font-semibold">{t('landing2.mini.appr_role_approver')}</span>
          <div className="w-10 h-10 rounded-full border-2 border-purple-500/80 bg-purple-500/10 flex items-center justify-center text-[10px] text-purple-300 font-bold rotate-[-12deg] shadow-[0_0_12px_rgba(123,57,252,0.3)]">
            {t('landing2.mini.appr_stamp_approved')}
          </div>
        </div>
      </div>
    </div>
  );
}

export default MiniApproval;
