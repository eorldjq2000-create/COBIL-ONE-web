"use client";

import React from "react";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { Calculator, ShoppingBag, Factory, FileCheck, ArrowUpRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import HelpTooltip from "@/components/common/HelpTooltip";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";
import { CustomDashboardMetricsExtra } from "./CustomDashboardMetricsExtra";

interface CustomDashboardMetricsProps {
  visibleWidgets: DashboardWidgetVisibility;
  salesSummary: { totalOrders: number; activePurchases: number };
  mesSummary: { activeOrderCount: number; topOrderName: string; progress: number | null };
  approvalSummary: { pendingCount: number };
  qmsSummary: { totalInspections: number; passRate: number | null; activeNcrs: number };
  hrSummary: { totalStaff: number; attendanceRate: number | null };
  oeeSummary: { oeePercent: number; grade: string } | null;
}

export function CustomDashboardMetrics({
  visibleWidgets, salesSummary, mesSummary, approvalSummary, qmsSummary, hrSummary, oeeSummary,
}: CustomDashboardMetricsProps) {
  const router = useLocalizedRouter();
  const { t, formatCurrency } = useLanguage();
  const { accumRevenue, netIncome, loading: financeLoading } = useFinanceDashboard();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. 스마트 회계 & 자금 */}
      {visibleWidgets.finance && (
        <div
          onClick={() => router.push("/finance")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-emerald-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-emerald-500" />
              {t("스마트 회계 & 자금")}
              <HelpTooltip
                title={t("스마트 회계 & 자금")}
                text={t("전표 분개장 및 매출/비용 데이터를 실시간으로 집계하여 기업의 총매출과 당기순이익을 즉시 산출합니다.")}
              />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-emerald-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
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

      {/* 2. 스마트 영업 & 구매 */}
      {visibleWidgets.sales && (
        <div
          onClick={() => router.push("/orders/sales-orders")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-blue-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-blue-500" />
              {t("스마트 영업 & 구매")}
              <HelpTooltip
                title={t("영업 및 발주 관리")}
                text={t("고객사 견적서가 수주로 자동 전환된 건수와 협력사 발주 진행 상황을 실시간 모니터링합니다.")}
              />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-blue-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {salesSummary.totalOrders} <span className="text-sm font-normal text-neutral-500">{t("건 수주")} ({t("최근 20건")})</span>
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("진행 중 발주")}: {salesSummary.activePurchases}{t("건")} ({t("최근 20건")})</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. MES 생산 & BOM */}
      {visibleWidgets.mes && (
        <div
          onClick={() => router.push("/production/routing")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-indigo-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Factory className="w-4 h-4 text-indigo-500" />
              {t("MES 생산 & BOM")}
              <HelpTooltip
                title={t("MES 생산 라우팅")}
                text={t("다단계 BOM 자재 소요량(MRP)과 각 공정 라우팅별 실시간 생산 진행률을 추적합니다.")}
              />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {mesSummary.activeOrderCount} <span className="text-sm font-normal text-neutral-500">{t("개 공정 진행")}</span>
            </div>
            {mesSummary.progress !== null ? (
              <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-2">
                <div className="bg-indigo-500 h-full transition-all" style={{ width: `${mesSummary.progress}%` }} />
              </div>
            ) : (
              <div className="text-xs text-neutral-400 mt-2">
                {t("진행률")}: {t("—")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. 스마트 결재 라인 */}
      {visibleWidgets.approval && (
        <div
          onClick={() => router.push("/approval")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-purple-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-purple-500" />
              {t("스마트 결재 라인")}
              <HelpTooltip
                title={t("전자결재 & 대결 위임")}
                text={t("현재 내 차례에 대기 중인 결재 기안서 건수이며, 디지털 서명 및 부재 시 대결 위임이 연동됩니다.")}
              />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-purple-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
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

      <CustomDashboardMetricsExtra
        visibleWidgets={visibleWidgets} qmsSummary={qmsSummary} hrSummary={hrSummary} oeeSummary={oeeSummary}
      />
    </div>
  );
}
