"use client";

import React, { ComponentProps } from "react";
import { Package } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import InventoryTab from "@/components/dashboard/InventoryTab";
import { useCustomDashboardData } from "./custom/useCustomDashboardData";
import { CustomDashboardMetrics } from "./custom/CustomDashboardMetrics";
import { CustomDashboardEmpty } from "./custom/CustomDashboardEmpty";

interface CustomDashboardTabProps {
  inventoryTabProps: ComponentProps<typeof InventoryTab>;
}

export default function CustomDashboardTab({ inventoryTabProps }: CustomDashboardTabProps) {
  const { t } = useLanguage();
  const {
    isLoading,
    visibleWidgets,
    salesSummary,
    mesSummary,
    approvalSummary,
  } = useCustomDashboardData();

  const activeWidgetCount = Object.values(visibleWidgets).filter(Boolean).length;

  if (isLoading) {
    return (
      <div className="p-12 text-center text-neutral-500 dark:text-neutral-400 font-medium animate-pulse">
        {t("커스텀 대시보드 위젯 데이터를 로드 중입니다...")}
      </div>
    );
  }

  if (activeWidgetCount === 0) {
    return <CustomDashboardEmpty />;
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* 1. 요약 메트릭 카드 영역 */}
      <CustomDashboardMetrics
        visibleWidgets={visibleWidgets}
        salesSummary={salesSummary}
        mesSummary={mesSummary}
        approvalSummary={approvalSummary}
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
    </div>
  );
}
