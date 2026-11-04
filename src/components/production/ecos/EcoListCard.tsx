'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EcoDoc } from '@/lib/production/ecos/types';
import { GitPullRequest } from 'lucide-react';

interface EcoListCardProps {
  ecos: EcoDoc[];
  loading: boolean;
  onSelectEco: (eco: EcoDoc) => void;
}

export default function EcoListCard({ ecos, loading, onSelectEco }: EcoListCardProps) {
  const { t } = useLanguage();

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-3 font-jakarta">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <GitPullRequest className="w-4 h-4 text-purple-500" />
          <span>{t('설계변경(ECO) 이력 및 진행 현황')}</span>
        </h3>
        <span className="text-xs text-neutral-400">{ecos.length}{t('건')}</span>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-neutral-400">{t('데이터 로딩 중...')}</div>
      ) : ecos.length === 0 ? (
        <div className="p-6 text-center text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-950/50 rounded-xl">
          {t('등록된 설계변경(ECO) 요청이 없습니다.')}
        </div>
      ) : (
        <div className="space-y-2">
          {ecos.map((eco) => (
            <div
              key={eco.id}
              onClick={() => onSelectEco(eco)}
              className="p-3 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 hover:bg-neutral-100/60 dark:hover:bg-neutral-800/60 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-neutral-400">{eco.no}</span>
                <span className="font-semibold">{eco.title}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800">
                  {eco.from_rev} → {eco.to_rev}
                </span>
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="text-neutral-400">{t('적용')}: {eco.effective_date}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {eco.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
