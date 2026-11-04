"use client";

import React from 'react';
import Link from 'next/link';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface MobileAiBriefingBannerProps {
  accumRevenue: number;
  expectedReceivables: number;
  lang: string;
}

export function MobileAiBriefingBanner({
  accumRevenue,
  expectedReceivables,
  lang
}: MobileAiBriefingBannerProps) {
  const { t } = useLanguage();

  return (
    <div className="relative overflow-hidden bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 rounded-3xl p-5 text-white shadow-xl shadow-blue-500/10">
      <div className="absolute -right-4 -bottom-4 w-32 h-32 bg-white dark:bg-neutral-950/10 rounded-full blur-2xl pointer-events-none" />
      <div className="flex items-center gap-2 text-blue-200 text-xs font-bold mb-2">
        <Sparkles className="w-4 h-4 text-amber-300" />
        <span>{t('경영 브리핑')}</span>
      </div>
      <p className="text-sm font-bold leading-relaxed mb-3">
        {accumRevenue > 0 
          ? `당월 누적 매출 ${accumRevenue.toLocaleString()}${t('원')} 달성 중. `
          : `이번 달 매출 데이터가 아직 집계되지 않았습니다. `}
        {expectedReceivables > 0 
          ? `예상 미수금 ${expectedReceivables.toLocaleString()}${t('원')} 회수가 시급합니다.`
          : `현재 미수금 없이 정상적으로 관리되고 있습니다.`}
      </p>
      <Link 
        href={`/${lang}/finance`} 
        prefetch={false} 
        className="inline-flex items-center gap-1.5 text-xs font-bold bg-white dark:bg-neutral-950/20 hover:bg-white dark:bg-neutral-950/30 backdrop-blur-md px-3.5 py-1.5 rounded-full transition-colors"
      >
        <span>{t('자세히 보기')}</span>
        <ArrowUpRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
