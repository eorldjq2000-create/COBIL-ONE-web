"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Wrench, RefreshCw, Plus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PredictiveMaintenanceHeaderProps {
  onFlushShots: () => void;
  onOpenShotModal: () => void;
}

export default function PredictiveMaintenanceHeader({
  onFlushShots,
  onOpenShotModal,
}: PredictiveMaintenanceHeaderProps) {
  const { t } = useLanguage();

  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center gap-4">
        <Link
          href="/production"
          className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition"
        >
          <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-6 h-6 text-purple-600" />
            {t("설비 ․ 금형 예지보전 (Predictive Maintenance)")}
          </h1>
          <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
            {t(
              "2중 에지 로깅 큐 및 마모율 분석 기반의 스마트 팩토리 예방 정비 및 정비지시서 자동화"
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onFlushShots}
          className="px-3 py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-800 dark:text-neutral-200 font-bold text-xs rounded-xl flex items-center gap-1.5 transition"
        >
          <RefreshCw className="w-4 h-4 text-purple-600" />
          {t("동기화 수동 실행")}
        </button>
        <button
          onClick={onOpenShotModal}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition"
        >
          <Plus className="w-4 h-4" />
          {t("타발수 수동 기록")}
        </button>
      </div>
    </header>
  );
}
