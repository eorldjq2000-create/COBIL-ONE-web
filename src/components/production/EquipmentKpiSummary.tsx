"use client";

import React from "react";
import { CheckCircle2, Wrench, AlertOctagon } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface SafeguardItem {
  equipmentId: string;
  equipmentName: string;
  actionType: string;
  badgeColor?: string;
  title: string;
  guideline: string;
}

interface EquipmentKpiSummaryProps {
  safeguards: SafeguardItem[];
  equipments: any[];
  onCreateWorkOrder: (equipment: any) => void;
}

export default function EquipmentKpiSummary({
  safeguards,
  equipments,
  onCreateWorkOrder,
}: EquipmentKpiSummaryProps) {
  const { t } = useLanguage();

  const criticalCount = safeguards.filter((s) => s.actionType === "CRITICAL_REPLACE").length;
  const warningCount = safeguards.filter((s) => s.actionType === "MAINTENANCE_REQUIRED").length;
  const normalCount = safeguards.filter((s) => s.actionType === "NORMAL").length;

  return (
    <div className="space-y-4">
      {/* 요약 KPI 카운터 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">
              {t("정상 가동 설비")}
            </span>
            <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {normalCount}{t("대")}
            </span>
          </div>
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">
              {t("예방 정비 요망")}
            </span>
            <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">
              {warningCount}{t("대")}
            </span>
          </div>
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-600 rounded-xl">
            <Wrench className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">
              {t("한계 도달 (교체 경보)")}
            </span>
            <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">
              {criticalCount}{t("대")}
            </span>
          </div>
          <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
            <AlertOctagon className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 경보 세이프가드 헤더 배지 */}
      {safeguards
        .filter((s) => s.actionType !== "NORMAL")
        .map((sg, idx) => (
          <div
            key={idx}
            className={`p-4 rounded-2xl text-xs font-bold flex items-center justify-between shadow-sm ${
              sg.badgeColor === "rose"
                ? "bg-rose-600 text-white animate-pulse"
                : "bg-amber-500 text-white"
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-5 h-5 shrink-0" />
              <div>
                <div className="font-extrabold text-sm">{sg.title}</div>
                <div className="text-[11px] opacity-90">{sg.guideline}</div>
              </div>
            </div>
            <button
              onClick={() => {
                const eq = equipments.find((e) => e.id === sg.equipmentId);
                if (eq) onCreateWorkOrder(eq);
              }}
              className="px-3 py-1.5 bg-black/20 hover:bg-black/40 text-white text-xs font-extrabold rounded-xl transition shrink-0 ml-4"
            >
              {t("정비지시 즉시 발행")}
            </button>
          </div>
        ))}
    </div>
  );
}
