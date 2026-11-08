"use client";

import React from "react";
import { TrendingUp, Wallet, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatExpenseKrw } from "@/app/[lang]/finance/expenses/expenseV2.schemas";

interface NetIncomeCardProps {
  netIncome: number;
  netIncomeGrowthRate: number | null;
  expectedReceivables: number;
  fixedExpense: string | null;
}

export function NetIncomeCard({
  netIncome,
  netIncomeGrowthRate,
  expectedReceivables,
  fixedExpense,
}: NetIncomeCardProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="md:col-span-8 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-8 text-white shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[280px]">
      <div className="relative z-10 flex justify-between items-start">
        <div>
          <h3 className="text-blue-100 font-bold mb-2">{t('fin.netIncome') || "이번 달 누적 순수익 (Net Income)"}</h3>
          <div className="text-5xl font-black tracking-tight mb-2 font-mono">
            {formatCurrency(netIncome)}
          </div>
          {netIncomeGrowthRate !== null ? (
            <div className="flex items-center gap-2 text-sm font-bold bg-white dark:bg-neutral-950/20 px-3 py-1.5 rounded-lg w-fit backdrop-blur-md">
              {netIncomeGrowthRate >= 0 ? <ArrowUpRight className="w-4 h-4 text-emerald-300" /> : <ArrowDownRight className="w-4 h-4 text-pink-300" />}
              <span>{t('fin.momGrowth') || "전월 대비"} {netIncomeGrowthRate >= 0 ? '+' : ''}{netIncomeGrowthRate.toFixed(1)}%</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-bold bg-white dark:bg-neutral-950/20 px-3 py-1.5 rounded-lg w-fit backdrop-blur-md">
              <span className="text-white">{t("전월 마감 데이터 수집 중")}</span>
            </div>
          )}
        </div>
        <div className="bg-white dark:bg-neutral-950/10 p-4 rounded-2xl backdrop-blur-sm">
          <Wallet className="w-10 h-10 text-blue-100" />
        </div>
      </div>

      <div className="relative z-10 mt-8 grid grid-cols-2 gap-4">
        <div className="bg-white dark:bg-neutral-950/10 p-4 rounded-2xl backdrop-blur-sm border border-white/10">
          <p className="text-xs text-blue-200 mb-1">{t('fin.expectedRevenue') || "이번 달 예상 수입"}</p>
          <p className="text-xl font-bold font-mono">{formatCurrency(expectedReceivables)}</p>
        </div>
        <div className="bg-white dark:bg-neutral-950/10 p-4 rounded-2xl backdrop-blur-sm border border-white/10">
          <p className="text-xs text-blue-200 mb-1">{t('fin.fixedExpenses') || "이번 달 확정 지출"}</p>
          <p className="text-xl font-bold font-mono">
            {fixedExpense !== null ? `${formatExpenseKrw(fixedExpense)} ${t('원')}` : t('준비 중')}
          </p>
        </div>
      </div>

      <div className="absolute right-0 top-0 opacity-10 pointer-events-none transform translate-x-1/4 -translate-y-1/4">
        <TrendingUp className="w-96 h-96" />
      </div>
    </div>
  );
}
