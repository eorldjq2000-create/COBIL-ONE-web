"use client";

import React from "react";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { ShieldCheck, Users, Gauge, TrendingUp, ArrowUpRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import HelpTooltip from "@/components/common/HelpTooltip";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";

// Widgets 5-8 of CustomDashboardMetrics (QMS, HR, OEE, cashflow), rendered as grid children.
interface CustomDashboardMetricsExtraProps {
  visibleWidgets: DashboardWidgetVisibility;
  qmsSummary: { totalInspections: number; passRate: number | null; activeNcrs: number };
  hrSummary: { totalStaff: number; attendanceRate: number | null };
  oeeSummary: { oeePercent: number; grade: string } | null;
}

export function CustomDashboardMetricsExtra({
  visibleWidgets, qmsSummary, hrSummary, oeeSummary,
}: CustomDashboardMetricsExtraProps) {
  const router = useLocalizedRouter();
  const { t } = useLanguage();

  return (
    <>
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
                  title={t("설비 종합 효율")}
                  text={t("계획한 시간 동안 설비가 멈추지 않고, 제 속도로, 좋은 제품을 만든 정도입니다. 85% 이상이면 아주 좋은 수준입니다.")}
                />
              </span>
              <span className="text-[10px] bg-orange-50 text-orange-600 dark:bg-orange-900/30 px-2 py-0.5 rounded-md font-semibold">
                {t('국제 기준')}
              </span>
            </div>
            <div className="mt-3 space-y-1">
              {oeeSummary ? (
                <>
                  <div className="text-2xl font-black text-neutral-900 dark:text-white">
                    {oeeSummary.oeePercent}% <span className="text-sm font-normal text-neutral-500">{t("OEE")}</span>
                  </div>
                  {Number(oeeSummary.oeePercent) >= 85 && (
                    <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>{t("아주 좋은 가동 상태")}</span>
                    </div>
                  )}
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
              {/* 고정 예시 수치(+1.2억·0건)를 실제 값처럼 보여주던 것을 걷어냄 — 계산은 채권·채무 만기 화면에서 */}
              <div className="text-sm font-bold text-neutral-900 dark:text-white">
                {t("채권·채무 만기 대조로 90일 잔고를 계산합니다")}
              </div>
              <div className="text-xs text-cyan-600 dark:text-cyan-400 font-semibold">
                {t("자금 일정 화면에서 보기")} →
              </div>
            </div>
          </div>
        )}
    </>
  );
}
