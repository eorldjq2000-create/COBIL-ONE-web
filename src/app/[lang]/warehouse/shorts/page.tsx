"use client";

import React, { useState, useEffect, Suspense } from "react";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";
import { AlertCircle } from "lucide-react";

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
  const [loading, setLoading] = useState(true);

  // Firestore Inventory 실시간 구독 (Cleanup 필수 적용)
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "Inventory"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: WarehouseShortsItem[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const qty = Number(data.quantity || 0);
          const safeQty = Number(data.safety_stock || 10);
          const progress = Math.min(Math.round((qty / (safeQty * 2)) * 100), 100);
          
          let status = "정상";
          if (qty <= 0) status = "품절";
          else if (qty <= safeQty) status = "재고 부족";

          return {
            id: d.id,
            title: `${data.name || data.item_name || "자재 품목"} (${data.sku || data.barcode || "SKU-000"})`,
            status: status,
            assignee: data.created_by || appUser.user_name || "창고 관리자",
            date: data.updated_at ? new Date(data.updated_at.seconds * 1000).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
            progress: progress,
            relations: [
              { id: "r1", name: t("소속 창고"), detail: data.list_name || data.location || t("본사 메인 창고") },
              { id: "r2", name: t("현재 수량 / 안전 재고"), detail: `${qty.toLocaleString()} EA / ${safeQty.toLocaleString()} EA` },
              { id: "r3", name: t("단가 / 잔액"), detail: `${formatCurrency(Number(data.unit_price || 0))} (합계: ${formatCurrency((qty * Number(data.unit_price || 0)))})` },
            ],
            logs: [
              { id: "l1", timestamp: new Date().toISOString().replace("T", " ").substring(0, 16), user: appUser.user_name || "시스템", action: t("실시간 재고 상태 트래킹 동기화") }
            ]
          };
        })
        .filter((item) => item.status === "재고 부족" || item.status === "품절");

      setItems(docs);
      setLoading(false);
    }, (err) => {
      console.error("Inventory shorts sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code, t]);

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
        <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3 max-w-md shadow">
          <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('재고 부족 또는 품절 품목이 없습니다.')}</p>
          <p className="text-xs text-neutral-400">{t('현재 모든 자재 및 상품의 수량이 안전 재고 이상으로 유지되고 있습니다.')}</p>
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
