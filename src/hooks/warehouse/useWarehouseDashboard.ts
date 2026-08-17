"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useDashboardGreeting } from "@/app/[lang]/dashboard/components/useDashboardGreeting";
import { useDashboardInventorySignals } from "@/hooks/mydb-dashboard/useDashboardInventorySignals";
import { useDashboardInventoryTable } from "@/hooks/mydb-dashboard/useDashboardInventoryTable";
import { useDashboardLists } from "@/hooks/mydb-dashboard/useDashboardLists";

export function useWarehouseDashboard() {
  const { appUser, currentViewBranchId } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const { t } = useLanguage();

  const { lists } = useDashboardLists({ appUser, currentViewBranchId, isDemoMode });
  const inventorySignals = useDashboardInventorySignals({ appUser, lists, isDemoMode });
  const inventoryTable = useDashboardInventoryTable({
    allItems: inventorySignals.allItems,
    appUser,
    lists,
  });

  const isCEO = appUser?.rank === "대표" || appUser?.role === "master";
  const greetingMessage = useDashboardGreeting(isCEO, t);

  return {
    appUser,
    greetingMessage,
    isCEO,
    lists,
    ...inventorySignals,
    ...inventoryTable,
  };
}
