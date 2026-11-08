"use client";

import React from 'react';
import { Coins, Repeat, TrendingUp } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import type { ExpenseDashboardSummary } from '@/hooks/useExpenseDashboard';
import { formatExpenseKrw } from '@/app/[lang]/finance/expenses/expenseV2.schemas';

interface ExpenseSummaryCardsProps {
  summary: ExpenseDashboardSummary;
  monthLabel: string;
}

export default function ExpenseSummaryCards({
  summary,
  monthLabel
}: ExpenseSummaryCardsProps) {
  const { t } = useLanguage();
  // 월 라벨 가공 (예: "2026-07" -> "7월")
  const monthPart = monthLabel ? monthLabel.split('-')[1] : '';
  const formattedMonth = monthPart ? `${parseInt(monthPart, 10)}월` : '';

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in">
      {/* 1. 총 지출 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{formattedMonth} {t('총 지출 (회사)')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {summary.grandTotal !== null ? `${formatExpenseKrw(summary.grandTotal)} ${t('원')}` : t('금액 미제공')}
          </h2>
          <p className="text-[10px] text-gray-400 font-bold">{t('고정비 + 변동비 합산')}</p>
        </div>
        <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl text-indigo-650 dark:text-indigo-400">
          <Coins className="w-6 h-6" />
        </div>
      </div>

      {/* 2. 월 고정 지출 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{t('월 고정 지출')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {summary.fixedTotal !== null ? `${formatExpenseKrw(summary.fixedTotal)} ${t('원')}` : t('준비 중')}
          </h2>
          <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">
            {summary.fixedCount !== null ? `${summary.fixedCount}${t('건 · 매월 동일 자동 발생')}` : t('준비 중: 경비 분류 자원 필요')}
          </p>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl text-emerald-600 dark:text-emerald-400">
          <Repeat className="w-6 h-6" />
        </div>
      </div>

      {/* 3. 월 변동 지출 카드 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between transition-transform hover:scale-[1.01]">
        <div className="space-y-1">
          <span className="text-xs font-bold text-gray-400 dark:text-neutral-500">{formattedMonth} {t('변동 지출')}</span>
          <h2 className="text-xl font-extrabold text-neutral-950 dark:text-white font-mono">
            {summary.variableTotal !== null ? `${formatExpenseKrw(summary.variableTotal)} ${t('원')}` : t('준비 중')}
          </h2>
          <p className="text-[10px] text-rose-500 dark:text-rose-400 font-bold">
            {summary.variableCount !== null ? `${summary.variableCount}${t('건 · 기안 승인 및 영수증 연동')}` : t('준비 중: 경비 분류 자원 필요')}
          </p>
        </div>
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 rounded-2xl text-rose-500 dark:text-rose-400">
          <TrendingUp className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}
