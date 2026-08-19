"use client";

import React, { useState, ComponentProps } from "react";
import { Package, Sliders, LayoutDashboard, Sparkles, BookOpen } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import InventoryTab from "@/components/dashboard/InventoryTab";
import { useGuideTour } from "@/contexts/GuideTourContext";
import WelcomeTourPrompt from "@/components/common/WelcomeTourPrompt";
import { useCustomDashboardData } from "./custom/useCustomDashboardData";
import { CustomDashboardMetrics } from "./custom/CustomDashboardMetrics";
import { CustomDashboardEmpty } from "./custom/CustomDashboardEmpty";
import { CustomWidgetConfigModal } from "./custom/CustomWidgetConfigModal";

interface CustomDashboardTabProps {
  inventoryTabProps: ComponentProps<typeof InventoryTab>;
}

export default function CustomDashboardTab({ inventoryTabProps }: CustomDashboardTabProps) {
  const { t } = useLanguage();
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const { startTour, openManual } = useGuideTour();

  const {
    isLoading,
    isSaving,
    visibleWidgets,
    updateWidgetVisibility,
    salesSummary,
    mesSummary,
    approvalSummary,
    qmsSummary,
    hrSummary,
    oeeSummary,
  } = useCustomDashboardData();

  const activeWidgetCount = Object.values(visibleWidgets).filter(Boolean).length;

  const handleStartDashboardTour = () => {
    startTour([
      {
        title: t("✨ 1분 대시보드 온보딩 가이드"),
        description: t("COBIL-ONE 맞춤형 대시보드에 오신 것을 환영합니다!\n기업의 회계, 영업, 품질, 생산, 인사 데이터를 한눈에 관리하는 방법을 1분 만에 안내해 드립니다."),
        moduleKey: "dashboard",
      },
      {
        title: t("⚙️ 위젯 구성 편집 (자유 배치)"),
        description: t("상단의 [위젯 구성 편집] 버튼을 눌러 우리 회사에 꼭 필요한 지표만 자유롭게 켜고 끌 수 있습니다.\n설정은 실시간으로 저장되어 영구 보존됩니다."),
        moduleKey: "dashboard",
      },
      {
        title: t("📊 실시간 핵심 지표 카드 & 원터치 이동"),
        description: t("누적 매출, 수주 현황, ISO 품질 합격률, OEE 설비효율 지표를 실시간 확인하세요.\n카드를 클릭하면 해당 세부 관리 화면으로 즉시 이동합니다."),
        moduleKey: "dashboard",
      },
      {
        title: t("📦 스마트 창고 & 실시간 재고 그리드"),
        description: t("하단 재고 뷰에서 바코드 스캔, LOT 재고실사, 안전재고 부족 알람을 실시간으로 확인하고 엑셀/인쇄 출력이 가능합니다."),
        moduleKey: "warehouse",
      },
    ]);
  };

  if (isLoading) {
    return (
      <div className="p-12 text-center text-neutral-500 dark:text-neutral-400 font-medium animate-pulse">
        {t("커스텀 대시보드 위젯 데이터를 로드 중입니다...")}
      </div>
    );
  }

  if (activeWidgetCount === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition"
          >
            <Sliders className="w-3.5 h-3.5" />
            {t("위젯 설정 열기")}
          </button>
        </div>
        <CustomDashboardEmpty />
        <CustomWidgetConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          currentVisibility={visibleWidgets}
          onSave={updateWidgetVisibility}
          isSaving={isSaving}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 상단 컨트롤 바 */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200/70 dark:border-neutral-800 rounded-2xl p-4">
        <div>
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            {t("기업 맞춤형 커스텀 대시보드")}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t("회계, 영업, 품질, 생산, 인사 등 활성화된 핵심 지표를 실시간으로 조망합니다.")} ({activeWidgetCount}{t("개 활성")})
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {/* 1분 가이드 투어 버튼 */}
          <button
            type="button"
            onClick={handleStartDashboardTour}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("✨ 1분 가이드 투어 ?")}
          </button>

          {/* 슬라이드오버 매뉴얼 버튼 */}
          <button
            type="button"
            onClick={() => openManual("dashboard")}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            {t("📖 실무 매뉴얼")}
          </button>

          {/* 위젯 편집 버튼 */}
          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xs transition"
          >
            <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("위젯 구성 편집")}
          </button>
        </div>
      </div>

      {/* 1. 요약 메트릭 카드 영역 */}
      <CustomDashboardMetrics
        visibleWidgets={visibleWidgets}
        salesSummary={salesSummary}
        mesSummary={mesSummary}
        approvalSummary={approvalSummary}
        qmsSummary={qmsSummary}
        hrSummary={hrSummary}
        oeeSummary={oeeSummary}
      />

      {/* 2. 창고 & 재고 위젯 */}
      {visibleWidgets.warehouse && (
        <div className="pt-2">
          <div className="flex items-center gap-2 mb-4">
            <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
              {t("스마트 창고 & 재고 실시간 대시보드")}
            </h3>
          </div>
          <InventoryTab {...inventoryTabProps} />
        </div>
      )}

      {/* 위젯 편집 모달 */}
      <CustomWidgetConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        currentVisibility={visibleWidgets}
        onSave={updateWidgetVisibility}
        isSaving={isSaving}
      />

      {/* 최초 1회 방문 온보딩 투어 제안 팝업 */}
      <WelcomeTourPrompt onStartTour={handleStartDashboardTour} />
    </div>
  );
}
