"use client";

import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import InventoryTab from "@/components/dashboard/InventoryTab";
import PrintOptionModal from "@/components/dashboard/PrintOptionModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWarehouseDashboard } from "@/hooks/warehouse/useWarehouseDashboard";
import { Package, Sparkles, BookOpen } from "lucide-react";
import { useGuideTour } from "@/contexts/GuideTourContext";
import MovingAverageValuation from "@/components/warehouse/valuation/MovingAverageValuation";
import AbcXyzPanel from "@/components/warehouse/AbcXyzPanel";
import WarehouseCapacityCard from "@/components/warehouse/WarehouseCapacityCard";

export default function WarehouseDashboardContent() {
  const { t } = useLanguage();
  const { startTour, openManual } = useGuideTour();
  const {
    isCEO,
    greetingMessage,
    lists,
    listCounts,
    allItems,
    isDownloading,
    setIsPrintModalOpen,
    handleDownloadBackup,
    lowStockItems,
    expiringItems,
    allItemsSearch,
    setAllItemsSearch,
    paginatedItems,
    handleSort,
    sortColumn,
    sortDirection,
    totalPages,
    currentPage,
    setCurrentPage,
    isPrintModalOpen,
    printSelectedList,
    setPrintSelectedList,
  } = useWarehouseDashboard();

  const handleStartWarehouseTour = () => {
    startTour([
      {
        title: t("📦 스마트 물류 & 재고 관리 1분 가이드"),
        description: t("전국 지점/창고 자재 수불, 실시간 LOT 추적, 안전재고 부족 알람 및 모바일 바코드 입출고 시스템입니다."),
        moduleKey: "warehouse",
      },
      {
        title: t("📊 ABC-XYZ 9분면 분류 & 안전재고/ROP"),
        description: t("품목별 출고 금액(ABC)과 수요 변동성(XYZ)을 자동 분석하여 적정 안전재고량과 재발주점(ROP)을 산출합니다. 창고 대시보드의 분석 실행 버튼으로 조회할 수 있습니다."),
        moduleKey: "warehouse",
      },
      {
        title: t("🚚 지점 간 재고 이동 & 엑셀/바코드 연동"),
        description: t("창고 간 재고 이동 요청 및 승인, 대량 엑셀 업로드/다운로드 및 바코드 라벨 즉시 인쇄를 지원합니다."),
        moduleKey: "warehouse",
      },
    ]);
  };

  const inventoryTabProps = {
    isCEO,
    greetingMessage,
    lists,
    listCounts,
    allItems,
    isDownloading,
    setIsPrintModalOpen,
    handleDownloadBackup,
    lowStockItems,
    expiringItems,
    allItemsSearch,
    setAllItemsSearch,
    paginatedItems,
    handleSort,
    sortColumn,
    sortDirection,
    totalPages,
    currentPage,
    setCurrentPage,
    totalCount: allItems.length,
    itemsPerPage: 50,
  };

  return (
    <SubscriptionGuard moduleId="core">
      <div className="p-4 md:p-6 w-full max-w-none min-h-[calc(100vh-32px)] flex flex-col space-y-6 select-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-neutral-900 dark:text-white">
                {t('sub.warehouse.dashboard') || '재고 대시보드'}
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {t('wh.dashboardDesc') || '전체 창고 자재 현황 및 실시간 재고 모니터링'}
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handleStartWarehouseTour}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              {t("✨ 창고 1분 투어 ?")}
            </button>

            <button
              type="button"
              onClick={() => openManual("warehouse")}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
              {t("📖 물류 매뉴얼")}
            </button>
          </div>
        </div>
        <MovingAverageValuation />
        <AbcXyzPanel />
        <WarehouseCapacityCard />
        <InventoryTab {...inventoryTabProps} />

        <PrintOptionModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          printSelectedList={printSelectedList}
          setPrintSelectedList={setPrintSelectedList}
          lists={lists}
          handlePrint={() => {
            setIsPrintModalOpen(false);
            if (typeof window !== "undefined") {
              window.print();
            }
          }}
        />
      </div>
    </SubscriptionGuard>
  );
}
