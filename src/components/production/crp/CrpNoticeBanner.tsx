"use client";

import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { MissingStandardHourItem } from '@/lib/production/crp/types';

interface CrpNoticeBannerProps {
  missingList: MissingStandardHourItem[];
}

export default function CrpNoticeBanner({ missingList }: CrpNoticeBannerProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  if (!missingList || missingList.length === 0) {
    return null;
  }

  const toggleExpand = function () {
    setExpanded((prev) => !prev);
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="font-semibold">
            {t('표준시간이 설정되지 않은 공정/품목이 있습니다.')} ({missingList.length}건)
          </span>
          <span className="text-amber-700 dark:text-amber-300">
            {t('표준시간이 없는 공정은 0분(부하 미반영)으로 계산됩니다.')}
          </span>
        </div>
        <button
          onClick={toggleExpand}
          className="flex items-center gap-1 font-medium text-amber-800 hover:underline dark:text-amber-300"
        >
          {expanded ? t('접기') : t('목록 보기')}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 divide-y divide-amber-200/60 rounded-lg border border-amber-200 bg-white/70 p-2 text-[11px] dark:divide-amber-900/40 dark:border-amber-900/60 dark:bg-neutral-900/60">
          {missingList.map((item, idx) => (
            <div key={`${item.item}-${item.station_name}-${idx}`} className="flex items-center justify-between py-1.5 px-2">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {item.item} ─ {item.station_name}
              </span>
              <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Info className="h-3 w-3" />
                {item.reason}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
