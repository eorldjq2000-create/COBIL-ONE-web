"use client";

import React from "react";
import { Calculator, ShoppingBag, Factory, FileCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";

interface CustomDashboardMetricsProps {
  visibleWidgets: DashboardWidgetVisibility;
  salesSummary: { totalOrders: number; activePurchases: number };
  mesSummary: { activeOrderCount: number; topOrderName: string; progress: number };
  approvalSummary: { pendingCount: number };
}

export function CustomDashboardMetrics({
  visibleWidgets,
  salesSummary,
  mesSummary,
  approvalSummary,
}: CustomDashboardMetricsProps) {
  const { t, formatCurrency } = useLanguage();
  const { accumRevenue, netIncome, loading: financeLoading } = useFinanceDashboard();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {visibleWidgets.finance && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-emerald-500" />
              {t("스마트 회계 & 자금")}
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 px-2 py-0.5 rounded-md font-semibold">
              {t("실시간")}
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {financeLoading ? "..." : formatCurrency(accumRevenue)}
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("당기순이익")}: {formatCurrency(netIncome)}</span>
            </div>
          </div>
        </div>
      )}

      {visibleWidgets.sales && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-blue-500" />
              {t("스마트 영업 & 구매")}
            </span>
            <span className="text-[10px] bg-blue-50 text-blue-600 dark:bg-blue-900/30 px-2 py-0.5 rounded-md font-semibold">
              {t("영업")}
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {salesSummary.totalOrders} <span className="text-sm font-normal text-neutral-500">{t("건 수주")}</span>
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("진행 중 발주")}: {salesSummary.activePurchases}{t("건")}</span>
            </div>
          </div>
        </div>
      )}

      {visibleWidgets.mes && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Factory className="w-4 h-4 text-indigo-500" />
              {t("MES 생산 & BOM")}
            </span>
            <span className="text-[10px] bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 px-2 py-0.5 rounded-md font-semibold">
              {t("공정")}
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {mesSummary.activeOrderCount} <span className="text-sm font-normal text-neutral-500">{t("개 공정 진행")}</span>
            </div>
            <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-2">
              <div className="bg-indigo-500 h-full transition-all" style={{ width: `${mesSummary.progress}%` }} />
            </div>
          </div>
        </div>
      )}

      {visibleWidgets.approval && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-amber-500" />
              {t("스마트 결재 라인")}
            </span>
            <span className="text-[10px] bg-amber-50 text-amber-600 dark:bg-amber-900/30 px-2 py-0.5 rounded-md font-semibold">
              {t("대기")}
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {approvalSummary.pendingCount} <span className="text-sm font-normal text-neutral-500">{t("건 결재 대기")}</span>
            </div>
            <div className="text-xs text-neutral-500">
              <span>{t("빠른 전자 결재 승인 필요")}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
