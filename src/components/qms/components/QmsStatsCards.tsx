"use client";

import React from "react";
import { Activity, AlertTriangle, Boxes, CheckCircle2, ShieldAlert } from "lucide-react";
import HelpTooltip from "@/components/common/HelpTooltip";
import { useLanguage } from "@/contexts/LanguageContext";

interface QmsStatsCardsProps {
  inspections: any[];
  ncrs: any[];
}

export function QmsStatsCards({ inspections, ncrs }: QmsStatsCardsProps) {
  const { t } = useLanguage();

  const totalInspections = inspections.length;
  const passCount = inspections.filter((i) => i.judgment === "PASS").length;
  const passRate = totalInspections > 0 ? ((passCount / totalInspections) * 100).toFixed(1) : "100.0";
  const openNcrs = ncrs.filter((n) => n.status !== "CLOSED").length;
  const heldLotsCount = ncrs.filter((n) => n.disposition?.action === "SCRAP" || n.status === "APPROVED").length;

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg">
          <Activity className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
            {t("총 검사 건수")}
            <HelpTooltip text="수입검사(IQC), 공정검사(IPQC), 출하검사(OQC)를 합산한 누적 품질 검사 건수입니다." />
          </div>
          <div className="text-xl font-bold text-neutral-800 dark:text-neutral-100">
            {totalInspections}
            <span className="text-xs font-normal text-neutral-400 ml-1">건</span>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 rounded-lg">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
            {t("공정 합격률 (ISO AQL)")}
            <HelpTooltip text="ISO 2859-1 통계적 샘플링 검사 기준에 따른 최종 합격률입니다." />
          </div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {passRate}
            <span className="text-xs font-normal ml-0.5">%</span>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 rounded-lg">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
            {t("미결 부적합(NCR)")}
            <HelpTooltip text="부적합 보고서(NCR) 중 원인 분석 및 처분이 완료되지 않은 건수입니다." />
          </div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400">
            {openNcrs}
            <span className="text-xs font-normal ml-1">건</span>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 rounded-lg">
          <Boxes className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
            {t("보류/격리 LOT")}
            <HelpTooltip text="품질 결함으로 창고 출고가 자동 잠금(Hold)된 불량 LOT 수량입니다." />
          </div>
          <div className="text-xl font-bold text-rose-600 dark:text-rose-400">
            {heldLotsCount}
            <span className="text-xs font-normal ml-1">LOT</span>
          </div>
        </div>
      </div>
    </div>
  );
}
