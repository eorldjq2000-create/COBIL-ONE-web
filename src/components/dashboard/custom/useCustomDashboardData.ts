"use client";

import { useState, useEffect } from "react";
import { doc, getDoc, collection, query, where, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";

export interface DashboardWidgetVisibility {
  finance: boolean;
  sales: boolean;
  warehouse: boolean;
  mes: boolean;
  approval: boolean;
}

export function useCustomDashboardData() {
  const { appUser } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [visibleWidgets, setVisibleWidgets] = useState<DashboardWidgetVisibility>({
    finance: true,
    sales: true,
    warehouse: true,
    mes: true,
    approval: true,
  });

  const [salesSummary, setSalesSummary] = useState({ totalOrders: 0, activePurchases: 0 });
  const [mesSummary, setMesSummary] = useState({ activeOrderCount: 0, topOrderName: "", progress: 0 });
  const [approvalSummary, setApprovalSummary] = useState({ pendingCount: 0 });

  useEffect(() => {
    const fetchWidgetSettingsAndSummaries = async () => {
      if (!appUser?.uid || !appUser?.company_code) {
        setIsLoading(false);
        return;
      }

      try {
        // 1. 위젯 설정을 Firestore에서 1회 조회
        const userRef = doc(db, "Users", appUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists() && snap.data().dashboard_widgets) {
          setVisibleWidgets(prev => ({ ...prev, ...snap.data().dashboard_widgets }));
        }

        const compCode = appUser.company_code;

        // 2. 영업/구매 요약 데이터 조회
        try {
          const salesRef = collection(db, "Companies", compCode, "SalesOrders");
          const salesSnap = await getDocs(query(salesRef, limit(20)));
          const purchaseRef = collection(db, "Companies", compCode, "PurchaseOrders");
          const purchaseSnap = await getDocs(query(purchaseRef, limit(20)));
          setSalesSummary({
            totalOrders: salesSnap.size,
            activePurchases: purchaseSnap.size
          });
        } catch (e) {
          console.error("Sales/Purchase summary fetch error:", e);
        }

        // 3. MES 생산 요약 데이터 조회
        try {
          const prodRef = collection(db, "Companies", compCode, "ProductionOrders");
          const prodSnap = await getDocs(query(prodRef, limit(10)));
          const activeOrders = prodSnap.docs
            .map(d => d.data() as { status?: string; product_name?: string; item_name?: string; progress?: number; completion_rate?: number })
            .filter(d => d.status === "IN_PROGRESS" || d.status === "PLANNED");
          if (activeOrders.length > 0) {
            setMesSummary({
              activeOrderCount: activeOrders.length,
              topOrderName: activeOrders[0].product_name || activeOrders[0].item_name || "생산 지시건",
              progress: activeOrders[0].progress || activeOrders[0].completion_rate || 65
            });
          } else {
            setMesSummary({ activeOrderCount: prodSnap.size, topOrderName: "생산 오더 대기중", progress: 0 });
          }
        } catch (e) {
          console.error("MES summary fetch error:", e);
        }

        // 4. 결재 대기 문서 요약 조회
        try {
          const appRef = collection(db, "Companies", compCode, "ApprovalDocuments");
          const appSnap = await getDocs(query(appRef, where("status", "==", "PENDING"), limit(10)));
          setApprovalSummary({ pendingCount: appSnap.size });
        } catch (e) {
          console.error("Approval summary fetch error:", e);
        }

      } catch (err) {
        console.error("CustomDashboard tab loading error:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchWidgetSettingsAndSummaries();
  }, [appUser?.uid, appUser?.company_code]);

  return {
    isLoading,
    visibleWidgets,
    salesSummary,
    mesSummary,
    approvalSummary,
  };
}
