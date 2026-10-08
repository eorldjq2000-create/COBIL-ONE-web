"use client";

import { useState, useEffect } from "react";
import { collection, collectionGroup, getDocs, getCountFromServer, onSnapshot, query, where } from "firebase/firestore";
import { getScopedDocs } from "@/lib/branch/clientScope";
import { db } from "@/lib/firebase";
import type { WarehouseShortsItem } from "./types";

interface UseShortsItemsParams {
  company_code?: string | null;
  userName?: string | null;
  formatCurrency: (amount: number) => string;
  t: (key: string) => string;
}

export function useShortsItems({ company_code, userName, formatCurrency, t }: UseShortsItemsParams) {
  const [items, setItems] = useState<WarehouseShortsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalMonitoredCount, setTotalMonitoredCount] = useState<number>(0);

  useEffect(() => {
    if (!company_code) {
      setLoading(false);
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let isCancelled = false;

    const fetchListsAndSubscribe = async () => {
      const listMap: Record<string, string> = {};
      const cc = company_code;

      try {
        const invListsSnap = await getScopedDocs(collection(db, "Companies", cc, "Inventory_Lists"));
        invListsSnap.docs.forEach((doc) => {
          const d = doc.data();
          if (d.list_name) listMap[doc.id] = d.list_name;
        });
      } catch (e) {
        console.error("Failed to fetch Inventory_Lists:", e);
      }

      try {
        const totalQ = query(collectionGroup(db, "Items"), where("company_code", "==", cc));
        const totalSnap = await getCountFromServer(totalQ);
        if (!isCancelled) {
          setTotalMonitoredCount(totalSnap.data().count);
        }
      } catch (e) {
        console.error("Failed to count total items:", e);
      }

      if (isCancelled) return;

      const q = query(
        collectionGroup(db, "Items"),
        where("company_code", "==", cc),
        where("status", "in", ["부족", "품절"])
      );

      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          if (isCancelled) return;
          const docs: WarehouseShortsItem[] = snapshot.docs
            .map((d) => {
              const data = d.data();
              if (data.is_deleted === true) return null;

              const listId = d.ref.parent.parent?.id || "";
              const listName = listMap[listId] || data.list_name || t("본사 메인 창고");

              const qty = Number(data.quantity || 0);
              const safeQty = Number(data.safety_stock ?? 10);
              const progress = safeQty <= 0 ? 100 : Math.min(Math.round((qty / (safeQty * 2)) * 100), 100);

              const status = data.status || (qty <= 0 ? "품절" : "부족");
              const itemTitle = `${data.item_name || data.name || "자재 품목"} (${data.sku_code || data.sku || "SKU-000"})`;

              const createdDate = data.created_at?.seconds
                ? new Date(data.created_at.seconds * 1000).toISOString().split("T")[0]
                : data.updated_at?.seconds
                ? new Date(data.updated_at.seconds * 1000).toISOString().split("T")[0]
                : new Date().toISOString().split("T")[0];

              const unitPrice = Number(data.price || data.unit_price || 0);

              return {
                id: d.id,
                title: itemTitle,
                status: status,
                assignee: data.created_by || userName || "창고 관리자",
                date: createdDate,
                progress: progress,
                relations: [
                  { id: "r1", name: t("소속 창고"), detail: listName },
                  { id: "r2", name: t("현재 수량 / 안전 재고"), detail: `${qty.toLocaleString()} EA / ${safeQty.toLocaleString()} EA` },
                  { id: "r3", name: t("단가 / 잔액"), detail: `${formatCurrency(unitPrice)} (합계: ${formatCurrency(qty * unitPrice)})` },
                ],
                logs: [
                  {
                    id: "l1",
                    timestamp: new Date().toISOString().replace("T", " ").substring(0, 16),
                    user: userName || "시스템",
                    action: t("실시간 재고 상태 트래킹 동기화"),
                  },
                ],
              };
            })
            .filter((item): item is WarehouseShortsItem => item !== null);

          setItems(docs);
          setLoading(false);
        },
        (err) => {
          console.error("Inventory shorts collectionGroup sync error:", err);
          setLoading(false);
        }
      );
    };

    fetchListsAndSubscribe();

    return () => {
      isCancelled = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [company_code, userName, formatCurrency, t]);

  return { items, loading, totalMonitoredCount };
}
