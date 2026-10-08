"use client";

import { useState } from "react";
import { Sparkles, BookOpen, QrCode, Plus, Lock, FileSpreadsheet } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useGuideTour } from "@/contexts/GuideTourContext";
import { useAuth } from "@/contexts/AuthContext";
import { hasPermission } from "@/utils/permissions";
import { QmsReportModal } from "../report/QmsReportModal";
import type { QmsTab } from "./QmsTabNav";

interface Props {
  activeTab: QmsTab;
  onScan: () => void;
  onCreateInsp: () => void;
  onCreateNcr: () => void;
  onCreateHold: () => void;
  onCreateSpec: () => void;
}

export function QmsHeaderActions({ activeTab, onScan, onCreateInsp, onCreateNcr, onCreateHold, onCreateSpec }: Props) {
  const { t } = useLanguage();
  const { startTour, openManual } = useGuideTour();
  const { appUser } = useAuth();
  const [showReportModal, setShowReportModal] = useState(false);
  const canViewReport = hasPermission(appUser, "canViewProduction");

  const handleStartQmsTour = () => {
    startTour([
      {
        targetSelector: ".qms-header-box",
        title: t("ISO 9001 / IATF 16949 품질 보증 센터"),
        description: t("원자재 수입검사(IQC), 공정검사(IPQC), 출하검사(OQC) 전 과정을 통계적 샘플링(ISO 2859-1 AQL)에 따라 자동 판정하고 부적합품을 완벽하게 추적 격리합니다."),
      },
      {
        targetSelector: ".qms-stats-grid",
        title: t("실시간 품질 KPI & AQL 합격률"),
        description: t("전사 누적 검사 건수, 통계적 합격률, 미결 NCR 및 격리된 불량 LOT 현황을 실시간 모니터링합니다."),
      },
      {
        targetSelector: ".qms-tabs-area",
        title: t("3대 품질 관리 서브시스템"),
        description: t("[품질 검사 현황], [부적합품(NCR) 관리], [LOT 보류 격리 센터] 탭을 전환하여 품질 문제를 원클릭으로 조치하세요."),
      },
    ]);
  };

  return (
    <div className="flex items-center flex-wrap gap-2">
      <button
        type="button"
        onClick={handleStartQmsTour}
        className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-indigo-200 dark:border-indigo-800"
      >
        <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
        {t("✨ 품질 1분 투어 ?")}
      </button>

      <button
        type="button"
        onClick={() => openManual("qms")}
        className="flex items-center gap-1 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 px-3 py-1.5 rounded-lg text-xs font-bold transition"
      >
        <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
        {t("📖 ISO QMS 매뉴얼")}
      </button>

      <button
        onClick={onScan}
        className="flex items-center gap-1 bg-neutral-800 hover:bg-neutral-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
      >
        <QrCode className="w-4 h-4" />
        {t("현장 바코드 스캔")}
      </button>

      {canViewReport && (
        <button
          type="button"
          onClick={() => setShowReportModal(true)}
          className="flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold transition border border-emerald-200 dark:border-emerald-800"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          {t("품질 보고서")}
        </button>
      )}

      {activeTab === "queue" && (
        <button
          onClick={onCreateInsp}
          className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {t("+ 대기 등록")}
        </button>
      )}

      {activeTab === "inspections" && (
        <button
          onClick={onCreateInsp}
          className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {t("+ 검사 판정 등록")}
        </button>
      )}

      {activeTab === "ncrs" && (
        <button
          onClick={onCreateNcr}
          className="flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {t("+ NCR 부적합 발행")}
        </button>
      )}

      {activeTab === "holds" && (
        <button
          onClick={onCreateHold}
          className="flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
        >
          <Lock className="w-4 h-4" />
          {t("+ LOT 보류 격리")}
        </button>
      )}

      {activeTab === "specs" && (
        <button
          onClick={onCreateSpec}
          className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          {t("+ 기준서 등록")}
        </button>
      )}

      {showReportModal && (
        <QmsReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
