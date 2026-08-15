"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Users, Percent, Calendar } from "lucide-react";

interface MarketingStatsCardsProps {
  totalCount: number;
  agreedCount: number;
  agreedRatio: number;
  currentMonthAgreedCount: number;
}

export function MarketingStatsCards({
  totalCount,
  agreedCount,
  agreedRatio,
  currentMonthAgreedCount,
}: MarketingStatsCardsProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
          <span>{t("전체 회원 수")}</span>
          <Users className="w-4 h-4 text-blue-500" />
        </div>
        <p className="text-2xl font-black text-neutral-900 dark:text-white">
          {totalCount.toLocaleString()} {t("명")}
        </p>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
          <span>{t("마케팅 동의자 수 (동의율)")}</span>
          <Percent className="w-4 h-4 text-emerald-500" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {agreedCount.toLocaleString()} {t("명")}
          </span>
          <span className="text-xs font-bold text-emerald-500">
            ({agreedRatio}%)
          </span>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
          <span>{t("이번 달 신규 동의")}</span>
          <Calendar className="w-4 h-4 text-indigo-500" />
        </div>
        <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
          {currentMonthAgreedCount.toLocaleString()} {t("명")}
        </p>
      </div>
    </div>
  );
}
