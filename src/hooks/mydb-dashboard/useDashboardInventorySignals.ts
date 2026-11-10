import { useEffect, useState } from "react";
import type { AppUser } from "@/contexts/AuthContext";
import { v2Fetch } from "@/lib/v2/client";
import { DEMO_ITEMS } from "@/lib/demoData";
import type { InventoryList, Item } from "./types";
import { toKstDateString } from "@/lib/kst";
import { computeInventorySignals } from "./dashboardInventory.logic";

interface StockBalanceRow {
  id?: string;
  item_id: string;
  warehouse_id?: string;
  location_id?: string;
  lot_id?: string;
  serial_id?: string;
  on_hand?: number | string;
  reserved?: number | string;
  hold?: number | string;
  expires_on?: string;
  expiration_date?: string;
  item_name?: string;
  sku_code?: string;
}

interface ItemRow {
  id: string;
  name: string;
  sku?: string;
  base_uom_id?: string;
  safety_stock_qty?: number | string;
}

interface UseDashboardInventorySignalsParams {
  appUser: AppUser | null;
  lists: InventoryList[];
  isDemoMode: boolean;
}

export function useDashboardInventorySignals({
  appUser,
  lists,
  isDemoMode,
}: UseDashboardInventorySignalsParams) {
  const [lowStockItems, setLowStockItems] = useState<Item[]>([]);
  const [expiringItems, setExpiringItems] = useState<Item[]>([]);
  const [listCounts, setListCounts] = useState<Record<string, number>>({});
  const [allItems, setAllItems] = useState<Item[]>([]);
  const [indexError, setIndexError] = useState<string | null>(null);
  const companyCode = appUser?.company_code;

  useEffect(() => {
    if (!companyCode) return;
    setIndexError(null);

    if (lists.length === 0) {
      if (isDemoMode) {
        setListCounts({ "demo-list": DEMO_ITEMS.length });
        setAllItems([...DEMO_ITEMS]);
        setLowStockItems(DEMO_ITEMS.filter((i) => i.status === "부족" || i.status === "품절"));
        setExpiringItems([]);
      } else {
        setListCounts({});
        setAllItems([]);
        setLowStockItems([]);
        setExpiringItems([]);
      }
      return;
    }

    const controller = new AbortController();
    const activeListIdSet = new Set(lists.map((l) => l.list_id));

    async function loadSignals() {
      try {
        const [balancesRes, itemsRes] = await Promise.all([
          v2Fetch<{ rows: StockBalanceRow[] }>('/api/v2/r/stock-balances', {
            companyId: companyCode || undefined,
            signal: controller.signal,
          }),
          v2Fetch<{ rows: ItemRow[] }>('/api/v2/r/items', {
            companyId: companyCode || undefined,
            signal: controller.signal,
          }),
        ]);

        const itemsMap = new Map((itemsRes.rows || []).map((it) => [it.id, it]));
        const counts: Record<string, number> = {};
        const items: Item[] = [];

        (balancesRes.rows || []).forEach((b) => {
          const warehouseId = b.warehouse_id || "";
          if (!activeListIdSet.has(warehouseId)) return;

          counts[warehouseId] = (counts[warehouseId] || 0) + 1;
          const itemMaster = itemsMap.get(b.item_id);
          const qty = Number(b.on_hand ?? 0);
          const safety = Number(itemMaster?.safety_stock_qty ?? 0);

          items.push({
            item_id: b.item_id,
            list_id: warehouseId,
            folder_id: "",
            item_name: itemMaster?.name || b.item_name || "미지정 품목",
            sku_code: itemMaster?.sku || b.sku_code || "",
            quantity: qty,
            unit: itemMaster?.base_uom_id || "개",
            safety_stock: safety,
            status: qty <= 0 ? "품절" : qty <= safety ? "부족" : "정상",
            expiration_date: b.expires_on || b.expiration_date || undefined,
          });
        });

        items.sort((a, b) => (a.item_name || "").localeCompare(b.item_name || ""));

        const targetItems = isDemoMode ? [...DEMO_ITEMS, ...items] : items;
        const { lowStock, expiring } = computeInventorySignals(targetItems, toKstDateString());

        if (isDemoMode) {
          counts["demo-list"] = DEMO_ITEMS.length;
        }

        setListCounts(counts);
        setAllItems(targetItems);
        setLowStockItems(lowStock);
        setExpiringItems(expiring);
      } catch (err: any) {
        if (controller.signal.aborted) return;
        console.error("Dashboard inventory load error:", err);
      }
    }

    loadSignals();
    return () => controller.abort();
  }, [companyCode, lists, isDemoMode]);

  return {
    allItems,
    expiringItems,
    indexError,
    listCounts,
    lowStockItems,
  };
}
