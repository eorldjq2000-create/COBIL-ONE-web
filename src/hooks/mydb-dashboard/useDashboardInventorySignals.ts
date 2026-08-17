import { useEffect, useState } from "react";
import { collectionGroup, onSnapshot, query, where } from "firebase/firestore";
import type { AppUser } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { DEMO_ITEMS } from "@/lib/demoData";
import type { InventoryList, Item } from "./types";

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

  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    setIndexError(null);

    if (lists.length === 0) {
      if (isDemoMode) {
        setListCounts({ "demo-list": DEMO_ITEMS.length });
        setAllItems([...DEMO_ITEMS]);
        setLowStockItems(DEMO_ITEMS.filter(i => i.status === "부족" || i.status === "품절"));
        setExpiringItems([]);
      } else {
        setListCounts({});
        setAllItems([]);
        setLowStockItems([]);
        setExpiringItems([]);
      }
      return;
    }

    const activeListIdSet = new Set(lists.map(l => l.list_id));

    // [PERF-02] Single unified Items collectionGroup query - computes signals in-memory
    const allItemsQuery = query(
      collectionGroup(db, "Items"),
      where("company_code", "==", appUser.company_code)
    );

    const unsubscribe = onSnapshot(allItemsQuery, (snapshot) => {
      const counts: Record<string, number> = {};
      const items: Item[] = [];

      snapshot.docs.forEach(doc => {
        const data = doc.data();
        if (data.is_deleted === true) return;

        const listId = doc.ref.parent.parent?.id || "";
        if (!activeListIdSet.has(listId)) return; // Exclude inactive or deleted lists

        counts[listId] = (counts[listId] || 0) + 1;
        items.push({ item_id: doc.id, list_id: listId, ...data } as Item);
      });

      items.sort((a, b) => (a.item_name || "").localeCompare(b.item_name || ""));

      const targetItems = isDemoMode ? [...DEMO_ITEMS, ...items] : items;
      const today = new Date();

      const lowStock = targetItems.filter(item => item.status === "부족" || item.status === "품절");
      const expiring = targetItems.filter(item => {
        if (!item.expiration_date) return false;
        const expDate = new Date(item.expiration_date);
        const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        (item as any)._diffDays = diffDays;
        return diffDays <= 30;
      }).sort((a, b) => ((a as any)._diffDays || 0) - ((b as any)._diffDays || 0));

      if (isDemoMode) {
        counts["demo-list"] = DEMO_ITEMS.length;
      }

      setListCounts(counts);
      setAllItems(targetItems);
      setLowStockItems(lowStock);
      setExpiringItems(expiring);
    }, (error: any) => {
      console.error("Dashboard items load error:", error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    return () => unsubscribe();
  }, [appUser?.company_code, lists, isDemoMode]);

  return {
    allItems,
    expiringItems,
    indexError,
    listCounts,
    lowStockItems,
  };
}
