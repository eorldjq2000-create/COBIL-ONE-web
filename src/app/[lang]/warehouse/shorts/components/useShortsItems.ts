"use client";

import { useState, useEffect } from "react";
import { collection, collectionGroup, getCountFromServer, onSnapshot, query, where } from "firebase/firestore";
import { getScopedDocs } from "@/lib/branch/clientScope";
import { db } from "@/lib/firebase";
import { toKstDateString, toKstDateTimeString } from "@/lib/kst";
import type { WarehouseShortsItem } from "./types";
import { safetyOf, shortageQty } from "./shorts.logic";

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
    const numFmt = new Intl.NumberFormat('ko-KR');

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
            .map((d): WarehouseShortsItem | null => {
              const data = d.data();
              if (data.is_deleted === true) return null;

              const listId = d.ref.parent.parent?.id || "";
              const listName = listMap[listId] || data.list_name || t("본사 메인 창고");

              const qty = Number(data.quantity || 0);
              const safety = safetyOf(data.safety_stock);
              const shortage = shortageQty(qty, safety);

              const progress = safety === null || safety <= 0
                ? 0
                : Math.min(Math.round((qty / (safety * 2)) * 100), 100);

              const status = data.status || (qty <= 0 ? "품절" : "부족");
              const rawItemName = data.item_name || data.name || t("자재 품목");
              const itemTitle = `${rawItemName} (${data.sku_code || data.sku || "SKU-000"})`;

              const createdDate = data.created_at?.seconds
                ? toKstDateString(new Date(data.created_at.seconds * 1000))
                : data.updated_at?.seconds
                ? toKstDateString(new Date(data.updated_at.seconds * 1000))
                : toKstDateString();

              const unitPrice = Number(data.price || data.unit_price || 0);
              const safetyDetail = safety !== null
                ? `${numFmt.format(safety)} EA`
                : t("안전재고 미설정");

              return {
                id: d.id,
                itemId: d.id,
                listId,
                name: rawItemName,
                title: itemTitle,
                status,
                assignee: data.created_by || userName || t("창고 관리자"),
                date: createdDate,
                progress,
                safety,
                shortage,
                quantity: qty,
                leadTimeDays: Number.isInteger(data.lead_time_days) && data.lead_time_days >= 1 ? data.lead_time_days : null,
                relations: [
                  { id: "r1", name: t("소속 창고"), detail: listName },
                  { id: "r2", name: t("현재 수량 / 안전 재고"), detail: `${numFmt.format(qty)} EA / ${safetyDetail}` },
                  { id: "r3", name: t("단가 / 잔액"), detail: `${formatCurrency(unitPrice)} (합계: ${formatCurrency(qty * unitPrice)})` },
                ],
                logs: [
                  {
                    id: "l1",
                    timestamp: toKstDateTimeString().substring(0, 16),
                    user: userName || t("시스템"),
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
