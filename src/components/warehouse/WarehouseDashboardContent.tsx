"use client";

import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import InventoryTab from "@/components/dashboard/InventoryTab";
import PrintOptionModal from "@/components/dashboard/PrintOptionModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWarehouseDashboard } from "@/hooks/warehouse/useWarehouseDashboard";
import { Package } from "lucide-react";

export default function WarehouseDashboardContent() {
  const { t } = useLanguage();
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
    <SubscriptionGuard moduleId="scm">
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
        </div>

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
