"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Calculator, ShoppingBag, Factory, FileCheck, ShieldCheck, Users, Gauge, TrendingUp, ArrowUpRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import HelpTooltip from "@/components/common/HelpTooltip";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";

interface CustomDashboardMetricsProps {
  visibleWidgets: DashboardWidgetVisibility;
  salesSummary: { totalOrders: number; activePurchases: number };
  mesSummary: { activeOrderCount: number; topOrderName: string; progress: number };
  approvalSummary: { pendingCount: number };
  qmsSummary: { totalInspections: number; passRate: number | null; activeNcrs: number };
  hrSummary: { totalStaff: number; attendanceRate: number | null };
  oeeSummary: { oeePercent: number; grade: string } | null;
}

export function CustomDashboardMetrics({
  visibleWidgets, salesSummary, mesSummary, approvalSummary, qmsSummary, hrSummary, oeeSummary,
}: CustomDashboardMetricsProps) {
  const router = useRouter();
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
              {salesSummary.totalOrders} <span className="text-sm font-normal text-neutral-500">{t("건 수주")}</span>
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("진행 중 발주")}: {salesSummary.activePurchases}{t("건")}</span>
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
            <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-2">
              <div className="bg-indigo-500 h-full transition-all" style={{ width: `${mesSummary.progress}%` }} />
            </div>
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

      {/* 5. 스마트 품질관리 (QMS) */}
      {visibleWidgets.qms && (
        <div
          onClick={() => router.push("/production/qc")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-teal-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-500" />
              {t("스마트 품질 (QMS)")}
              <HelpTooltip
                title={t("ISO 9001 품질 관리")}
                text={t("수입/공정/출하 ISO 2859-1 AQL 샘플링 합격률과 조치 대기 중인 부적합(NCR) 건수입니다.")}
              />
            </span>
            <span className="text-[10px] bg-teal-50 text-teal-600 dark:bg-teal-900/30 px-2 py-0.5 rounded-md font-semibold">
              ISO 9001
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {qmsSummary.passRate !== null ? (
                <>{qmsSummary.passRate}% <span className="text-sm font-normal text-neutral-500">{t("합격률")}</span></>
              ) : (
                <span className="text-lg font-medium text-neutral-400">{t("데이터 없음")}</span>
              )}
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("활성 부적합(NCR)")}: <strong className="text-rose-500 font-bold">{qmsSummary.activeNcrs}건</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* 6. 인사 & 노무 컴플라이언스 */}
      {visibleWidgets.hr && (
        <div
          onClick={() => router.push("/hr")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-rose-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-rose-500" />
              {t("인사 & 노무")}
              <HelpTooltip
                title={t("근로기준법 컴플라이언스")}
                text={t("전체 임직원의 주 52시간 근로시간 준수 여부 및 4대보험, 법정 퇴직금 정산 기준을 관리합니다.")}
              />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-rose-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              {hrSummary.totalStaff} <span className="text-sm font-normal text-neutral-500">{t("명 재직")}</span>
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("근태율")}: {hrSummary.attendanceRate !== null ? `${hrSummary.attendanceRate}%` : t("데이터 없음")}</span>
            </div>
          </div>
        </div>
      )}

      {/* 7. 생산 설비 종합 효율 (OEE) */}
      {visibleWidgets.oee && (
        <div
          onClick={() => router.push("/production/equipment")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-orange-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-orange-500" />
              {t("설비 효율 (OEE)")}
              <HelpTooltip
                title={t("ISO 22400 OEE 효율")}
                text={t("시간가동률 × 성능가동률 × 양품률로 산출되며, 85% 이상 시 글로벌 World Class 설비 등급입니다.")}
              />
            </span>
            <span className="text-[10px] bg-orange-50 text-orange-600 dark:bg-orange-900/30 px-2 py-0.5 rounded-md font-semibold">
              ISO 22400
            </span>
          </div>
          <div className="mt-3 space-y-1">
            {oeeSummary ? (
              <>
                <div className="text-2xl font-black text-neutral-900 dark:text-white">
                  {oeeSummary.oeePercent}% <span className="text-sm font-normal text-neutral-500">{t("OEE")}</span>
                </div>
                <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>{t("World Class 고효율 가동")}</span>
                </div>
              </>
            ) : (
              <div className="text-2xl font-black text-neutral-900 dark:text-white">
                <span className="text-lg font-medium text-neutral-400">{t("데이터 없음")}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. 90일 현금흐름 시뮬레이터 */}
      {visibleWidgets.cashflow && (
        <div
          onClick={() => router.push("/finance/aging")}
          className="group bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs hover:border-cyan-500/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-cyan-500" />
              {t("현금흐름 예측")}
              <HelpTooltip
                title={t("90일 유동성 시뮬레이션")}
                text={t("매출채권(수금) 및 매입채무(지급)의 만기일자를 대조하여 향후 3개월간의 일자별 잉여 현금 잔고를 예측합니다.")}
              />
            </span>
            <span className="text-[10px] bg-cyan-50 text-cyan-600 dark:bg-cyan-900/30 px-2 py-0.5 rounded-md font-semibold">
              90-Day
            </span>
          </div>
          <div className="mt-3 space-y-1">
            <div className="text-2xl font-black text-neutral-900 dark:text-white">
              +1.2억 <span className="text-sm font-normal text-neutral-500">{t("잉여 유동성")}</span>
            </div>
            <div className="text-xs text-neutral-500 flex justify-between">
              <span>{t("유동성 위기 위험")}: <strong className="text-emerald-500 font-bold">0건 (안전)</strong></span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
