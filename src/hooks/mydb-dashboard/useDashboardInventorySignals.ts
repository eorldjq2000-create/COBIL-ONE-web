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

    if (lists.length === 0) {
      if (isDemoMode) {
        setListCounts({ "demo-list": DEMO_ITEMS.length });
        setAllItems([...DEMO_ITEMS]);
      } else {
        setListCounts({});
        setAllItems([]);
      }
      return;
    }

    const activeListIdSet = new Set(lists.map(l => l.list_id));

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
        if (!activeListIdSet.has(listId)) return; // 현재 안 보이는/삭제된 리스트 제외

        counts[listId] = (counts[listId] || 0) + 1;
        items.push({ item_id: doc.id, list_id: listId, ...data } as Item);
      });

      items.sort((a, b) => (a.item_name || "").localeCompare(b.item_name || ""));

      if (isDemoMode) {
        counts["demo-list"] = DEMO_ITEMS.length;
        setListCounts(counts);
        setAllItems([...DEMO_ITEMS, ...items]);
      } else {
        setListCounts(counts);
        setAllItems(items);
      }
    }, (error) => {
      console.error("All items load error:", error);
    });

    return () => unsubscribe();
  }, [appUser?.company_code, lists, isDemoMode]);

  // Fetch low stock & expiring items
  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    setIndexError(null);

    const activeListIdSet = new Set(lists.map(l => l.list_id));

    const lowStockQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("status", "in", ["부족", "품절"])
    );
    
    const unsubscribeLowStock = onSnapshot(lowStockQuery, (snapshot) => {
      const data = snapshot.docs
        .map(doc => {
          const listId = doc.ref.parent.parent?.id || "";
          return { item_id: doc.id, list_id: listId, ...doc.data() };
        })
        .filter((item: any) => activeListIdSet.has(item.list_id) && item.is_deleted !== true) as Item[];
      setLowStockItems(data);
    }, (error: any) => {
      console.error("Low Stock Error:", error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    const expiringQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("expiration_date", ">=", "1000-01-01")
    );
    
    const unsubscribeExpiring = onSnapshot(expiringQuery, (snapshot) => {
      const today = new Date();
      const data = snapshot.docs
        .map(doc => {
          const listId = doc.ref.parent.parent?.id || "";
          return { item_id: doc.id, list_id: listId, ...doc.data() };
        })
        .filter((item: any) => activeListIdSet.has(item.list_id) && item.is_deleted !== true) as Item[];
      
      const filtered = data.filter(item => {
        if (!item.expiration_date) return false;
        const expDate = new Date(item.expiration_date);
        const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        (item as any)._diffDays = diffDays;
        return diffDays <= 30;
      }).sort((a, b) => ((a as any)._diffDays || 0) - ((b as any)._diffDays || 0));
      
      setExpiringItems(filtered);
    }, (error: any) => {
      console.error("Expiring Error:", error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    return () => {
      unsubscribeLowStock();
      unsubscribeExpiring();
    };
  }, [appUser?.company_code, lists]);

  // Synchronize dashboardTab from URL query params reactively

  return {
    allItems,
    expiringItems,
    indexError,
    listCounts,
    lowStockItems,
  };
}
