"use client";

import { useLanguage } from "@/contexts/LanguageContext";

export type QmsTab = "queue" | "inspections" | "ncrs" | "capas" | "sqm" | "holds" | "instruments" | "finishedGoods" | "specs" | "spc";

interface Props {
  activeTab: QmsTab;
  setActiveTab: (tab: QmsTab) => void;
  inspectionCount: number;
  ncrCount: number;
  hasProductionModule: boolean;
}

export function QmsTabNav({ activeTab, setActiveTab, inspectionCount, ncrCount, hasProductionModule }: Props) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
      <button
        onClick={() => setActiveTab("queue")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "queue"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("검사 대기")}
      </button>
      <button
        onClick={() => setActiveTab("inspections")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "inspections"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("품질 검사 현황")} ({inspectionCount})
      </button>
      <button
        onClick={() => setActiveTab("ncrs")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "ncrs"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("부적합품(NCR) 관리")} ({ncrCount})
      </button>
      <button
        onClick={() => setActiveTab("capas")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "capas"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("CAPA")}
      </button>
      <button
        onClick={() => setActiveTab("sqm")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "sqm"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("공급사 품질")}
      </button>
      <button
        onClick={() => setActiveTab("holds")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "holds"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("LOT 보류 격리 센터")}
      </button>
      <button
        onClick={() => setActiveTab("instruments")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "instruments"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("계측기 교정 이력")}
      </button>
      {hasProductionModule && (
        <button
          onClick={() => setActiveTab("finishedGoods")}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
            activeTab === "finishedGoods"
              ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
          }`}
        >
          {t("완제품 판정")}
        </button>
      )}
      <button
        onClick={() => setActiveTab("specs")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "specs"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("검사 기준서")}
      </button>
      <button
        onClick={() => setActiveTab("spc")}
        className={`px-4 py-2 text-xs font-semibold rounded-md transition ${
          activeTab === "spc"
            ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
            : "text-neutral-600 dark:text-neutral-400"
        }`}
      >
        {t("관리도")}
      </button>
    </div>
  );
}
