"use client";

import React, { useState, useEffect, Suspense } from "react";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, collectionGroup, query, where, onSnapshot, getDocs, getCountFromServer } from "firebase/firestore";
import { CheckCircle2 } from "lucide-react";

interface WarehouseShortsItem {
  id: string;
  title: string;
  status: string;
  assignee: string;
  date: string;
  progress: number;
  relations: Array<{ id: string; name: string; detail: string }>;
  logs: Array<{ id: string; timestamp: string; user: string; action: string }>;
}

function ShortsDashboardContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [items, setItems] = useState<WarehouseShortsItem[]>([]);
  const [totalMonitoredCount, setTotalMonitoredCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  // Firestore Inventory collectionGroup 실시간 구독 (Cleanup 및 1회성 Lists 매핑 포함)
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let isCancelled = false;

    const fetchListsAndSubscribe = async () => {
      const listMap: Record<string, string> = {};
      const cc = appUser.company_code;

      try {
        const invListsSnap = await getDocs(collection(db, "Companies", cc, "Inventory_Lists"));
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
              const safeQty = Number(data.safety_stock || 10);
              const progress = Math.min(Math.round((qty / (safeQty * 2)) * 100), 100);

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
                assignee: data.created_by || appUser.user_name || "창고 관리자",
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
                    user: appUser.user_name || "시스템",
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
  }, [appUser?.company_code, appUser?.user_name, formatCurrency, t]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 bg-white dark:bg-neutral-900 rounded-2xl shadow border border-neutral-200 dark:border-neutral-800 animate-pulse text-center w-full max-w-lg">
          <div className="h-6 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2 mx-auto mb-4" />
          <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4 mx-auto mb-2" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm max-w-md w-full space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
              {t('전체 재고 안전')}
            </h2>
            <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
              {t('재고 부족 또는 품절 품목이 없습니다.')}
            </p>
            <p className="text-xs text-neutral-400 dark:text-neutral-500">
              {t('현재 모든 자재 및 상품의 수량이 안전 재고 이상으로 유지되고 있습니다.')}
            </p>
          </div>
          {totalMonitoredCount > 0 && (
            <div className="pt-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t('총')} {totalMonitoredCount.toLocaleString()}{t('개 품목 실시간 모니터링 중')}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <SnapScrollContainer onSnapChange={(id) => console.log("Snapped to:", id)}>
      {items.map((item) => (
        <DetailDashboardTemplate key={item.id} id={item.id}>
          {/* Header */}
          <HeaderWidget
            title={item.title}
            status={item.status}
            assignee={item.assignee}
            date={item.date}
          />

          {/* Progress */}
          <ProgressWidget progress={item.progress} />

          {/* Flexible Layout for Relation & AuditLog */}
          <div className="flex flex-col md:flex-row gap-4 flex-1 min-h-0">
            <RelationWidget items={item.relations} />
            <AuditLogWidget logs={item.logs} />
          </div>
        </DetailDashboardTemplate>
      ))}
    </SnapScrollContainer>
  );
}

export default function WarehouseShortsDashboard() {
  const { t } = useLanguage();
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-neutral-50 dark:bg-black">
      {/* Premium Background Effects */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/20 dark:bg-blue-600/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-500/20 dark:bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <ShortsDashboardContent />
      </Suspense>
    </div>
  );
}
