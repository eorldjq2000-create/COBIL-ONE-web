"use client";

import React from "react";
import { Coins } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { expenseHealth } from "./financeCardCopy";

interface ExpenseRiskCardProps {
  totalExpense: number;
  fixedExpense: number;
}

export function ExpenseRiskCard({ totalExpense, fixedExpense }: ExpenseRiskCardProps) {
  const { t, formatCurrency } = useLanguage();
  const health = expenseHealth(totalExpense, fixedExpense);

  return (
    <div className="md:col-span-6 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[280px]">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
            {t("fin.totalExpenseSummary") || "통합 지출 요약 & 리스크 관리"}
          </h3>
          <div className="p-2 bg-pink-50 dark:bg-pink-900/30 rounded-lg text-pink-600">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-2xl">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              {t("fin.totalMonthlyExpense") || "이번 달 총 발생 지출"}
            </span>
            <span className="text-lg font-black text-gray-900 dark:text-white font-mono">
              {formatCurrency(totalExpense)}
            </span>
          </div>

          <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-2xl">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              {t("fin.fixedExpenseRatio") || "고정비 비중"}
            </span>
            <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 font-mono">
              {totalExpense > 0 ? ((fixedExpense / totalExpense) * 100).toFixed(1) : 0}%
            </span>
          </div>

          {health === "healthy" && (
            <div className="flex items-center justify-between p-3 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {t("fin.financialHealthStatus") || "재무 건전성 평가"}
              </span>
              <span className="text-xs font-extrabold px-2.5 py-1 bg-emerald-600 text-white rounded-full">
                {t("fin.statusHealthy") || "양호 (Stable)"}
              </span>
            </div>
          )}

          {health === "warning" && (
            <div className="flex items-center justify-between p-3 bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl border border-amber-100 dark:border-amber-900/40">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                {t("fin.financialHealthStatus") || "재무 건전성 평가"}
              </span>
              <span className="text-xs font-extrabold px-2.5 py-1 bg-amber-600 text-white rounded-full">
                {t("fin.statusWarning") || "주의 (Warning)"}
              </span>
            </div>
          )}

          {health === "critical" && (
            <div className="flex items-center justify-between p-3 bg-rose-50/60 dark:bg-rose-950/30 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                {t("fin.financialHealthStatus") || "재무 건전성 평가"}
              </span>
              <span className="text-xs font-extrabold px-2.5 py-1 bg-rose-600 text-white rounded-full">
                {t("fin.statusCritical") || "위험 (Critical)"}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
