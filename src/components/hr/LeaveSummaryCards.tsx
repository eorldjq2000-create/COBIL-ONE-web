"use client";

import React from 'react';
import { CalendarRange, Smile, AlertCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface LeaveSummaryCardsProps {
  totalAllocatedHours: number; // 부여받은 총 연차 시간 (예: 15일 = 120시간)
  usedHours: number;           // 사용한 총 연차 시간
  usedSickDays: number;        // 사용한 병가 일수
}

export default function LeaveSummaryCards({
  totalAllocatedHours,
  usedHours,
  usedSickDays
}: LeaveSummaryCardsProps) {
    const { t } = useLanguage();
  // 남은 시간 계산
  const remainingHours = Math.max(0, totalAllocatedHours - usedHours);

  // 일(Day)과 시간(Hour)으로 분할 환산 (1일 = 8시간 기준)
  const formatDaysAndHours = (hours: number) => {
    const d = Math.floor(hours / 8);
    const h = hours % 8;
    if (h === 0) return `${d}일`;
    return `${d}일 ${h}시간`;
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in">
      {/* 1. 남은 연차 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t('남은 연차 잔여량')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {formatDaysAndHours(remainingHours)}
          </h2>
          <p className="text-[10px] text-indigo-650 dark:text-indigo-400 font-bold font-mono">
            {t('총')}{remainingHours}{t('시간 잔여 (1일=8시간 기준)')}</p>
        </div>
        <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl text-indigo-650 dark:text-indigo-400">
          <CalendarRange className="w-6 h-6" />
        </div>
      </div>

      {/* 2. 사용한 연차 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t('당해 사용 연차')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {formatDaysAndHours(usedHours)}
          </h2>
          <p className="text-[10px] text-emerald-655 dark:text-emerald-400 font-bold">
            {t('누적')}{usedHours}{t('시간 소진 완료')}</p>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl text-emerald-600 dark:text-emerald-400">
          <Smile className="w-6 h-6" />
        </div>
      </div>

      {/* 3. 사용한 병가 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t('개인 질병/부상 병가')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {usedSickDays}{t('일 사용')}</h2>
          <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
            {t('취업규칙상 무급/유급 분리 정산 적용')}</p>
        </div>
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-2xl text-amber-600 dark:text-amber-400">
          <AlertCircle className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}
