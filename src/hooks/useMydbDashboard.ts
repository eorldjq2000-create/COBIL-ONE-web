import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useDashboardInventorySignals } from "./mydb-dashboard/useDashboardInventorySignals";
import { useDashboardInventoryTable } from "./mydb-dashboard/useDashboardInventoryTable";
import { useDashboardLists } from "./mydb-dashboard/useDashboardLists";
import { useDashboardWeather } from "./mydb-dashboard/useDashboardWeather";
import type { DashboardTabType } from "./mydb-dashboard/types";

export type { DashboardTabType, InventoryList, Item } from "./mydb-dashboard/types";

export function useMydbDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { appUser, currentViewBranchId } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [dashboardTab, setDashboardTab] = useState<DashboardTabType>("ai");
  const weatherState = useDashboardWeather();
  const { lists } = useDashboardLists({ appUser, currentViewBranchId, isDemoMode });
  const inventoryState = useDashboardInventorySignals({ appUser, lists, isDemoMode });
  const tableState = useDashboardInventoryTable({
    allItems: inventoryState.allItems,
    appUser,
    lists,
  });
  const isCEO = appUser?.rank === "대표" || appUser?.role === "master";

  useEffect(() => {
    if (typeof window === "undefined") return;
    ["/warehouse/transactions", "/warehouse/clients", "/meetings", "/settings", "/board/notice", "/support", "/system-notices"].forEach((path) => router.prefetch(path));
  }, [router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    lists.forEach((list) => router.prefetch("/warehouse/lists/" + list.list_id));
  }, [lists, router]);

  useEffect(() => {
    const tab = searchParams?.get("tab");
    if (tab === "calendar" || tab === "inventory" || tab === "ai") {
      setDashboardTab(tab);
    }
  }, [searchParams]);

  return {
    ...inventoryState,
    ...tableState,
    ...weatherState,
    dashboardTab,
    isCEO,
    isSearching,
    lists,
    searchQuery,
    setDashboardTab,
    setSearchQuery,
    setIsSearching,
    setMascotBubble: weatherState.setMascotBubble,
  };
}
