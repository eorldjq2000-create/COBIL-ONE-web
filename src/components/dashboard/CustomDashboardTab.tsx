"use client";

import React, { useState, useEffect } from "react";
import { doc, getDoc, collection, query, where, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { 
  Package, Calculator, ShoppingBag, Factory, FileCheck, Settings, ArrowRight
} from "lucide-react";
import Link from "next/link";
import InventoryTab from "@/components/dashboard/InventoryTab";

interface CustomDashboardTabProps {
  inventoryTabProps: any;
}

export default function CustomDashboardTab({ inventoryTabProps }: CustomDashboardTabProps) {
  const { appUser } = useAuth();
  const { t, formatCurrency } = useLanguage();
  const { accumRevenue, netIncome, expectedReceivables, loading: financeLoading } = useFinanceDashboard();

  const [isLoading, setIsLoading] = useState(true);
  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    sales: true,
    warehouse: true,
    mes: true,
    approval: true,
  });

  // 영업/구매 데이터
  const [salesSummary, setSalesSummary] = useState({ totalOrders: 0, activePurchases: 0 });
  // MES 생산 데이터
  const [mesSummary, setMesSummary] = useState({ activeOrderCount: 0, topOrderName: "", progress: 0 });
  // 결재 라인 데이터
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
          const activeOrders = prodSnap.docs.map(d => d.data()).filter((d: any) => d.status === "IN_PROGRESS" || d.status === "PLANNED");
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

  const activeWidgetCount = Object.values(visibleWidgets).filter(Boolean).length;

  if (isLoading) {
    return (
      <div className="p-12 text-center text-neutral-500 dark:text-neutral-400 font-medium animate-pulse">
        {t("커스텀 대시보드 위젯 데이터를 로드 중입니다...")}
      </div>
    );
  }

  if (activeWidgetCount === 0) {
    return (
      <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl border border-neutral-200 dark:border-neutral-800 rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto my-8">
        <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
          <Settings className="w-8 h-8 animate-spin-slow" />
        </div>
        <h3 className="text-xl font-bold text-neutral-900 dark:text-white">
          {t("표시할 대시보드 위젯이 없습니다")}
        </h3>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
          {t("설정 > 대시보드 설정 메뉴에서 원하는 모듈 위젯 스위치를 켜면 맞춤형 카드 대시보드가 자동으로 구성됩니다.")}
        </p>
        <Link
          href="/settings?tab=dashboard"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl transition-all shadow-md"
        >
          {t("⚙️ 대시보드 설정으로 이동")}
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* 1. 요약 메트릭 카드 영역 (회계, 영업, MES, 결재 위젯 선택 시 표시) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {visibleWidgets.finance && (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-emerald-500" />
                {t("스마트 회계 & 자금")}
              </span>
              <span className="text-[10px] bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 px-2 py-0.5 rounded-md font-semibold">
                {t("실시간")}
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="text-2xl font-black text-neutral-900 dark:text-white">
                {financeLoading ? "..." : formatCurrency(accumRevenue)}
              </div>
              <div className="text-xs text-neutral-500 flex justify-between">
                <span>{t("당기순이익")}: {formatCurrency(netIncome)}</span>
              </div>
            </div>
          </div>
        )}

        {visibleWidgets.sales && (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-blue-500" />
                {t("스마트 영업 & 구매")}
              </span>
              <span className="text-[10px] bg-blue-50 text-blue-600 dark:bg-blue-900/30 px-2 py-0.5 rounded-md font-semibold">
                {t("영업")}
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="text-2xl font-black text-neutral-900 dark:text-white">
                {salesSummary.totalOrders} <span className="text-sm font-normal text-neutral-500">{t("건 수주")}</span>
              </div>
              <div className="text-xs text-neutral-500 flex justify-between">
                <span>{t("진행 중 발주")}: {salesSummary.activePurchases}{t("건")}</span>
              </div>
            </div>
          </div>
        )}

        {visibleWidgets.mes && (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Factory className="w-4 h-4 text-indigo-500" />
                {t("MES 생산 & BOM")}
              </span>
              <span className="text-[10px] bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 px-2 py-0.5 rounded-md font-semibold">
                {t("공정")}
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="text-2xl font-black text-neutral-900 dark:text-white">
                {mesSummary.activeOrderCount} <span className="text-sm font-normal text-neutral-500">{t("개 공정 진행")}</span>
              </div>
              <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-2">
                <div className="bg-indigo-500 h-full transition-all" style={{ width: `${mesSummary.progress}%` }} />
              </div>
            </div>
          </div>
        )}

        {visibleWidgets.approval && (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-amber-500" />
                {t("스마트 결재 라인")}
              </span>
              <span className="text-[10px] bg-amber-50 text-amber-600 dark:bg-amber-900/30 px-2 py-0.5 rounded-md font-semibold">
                {t("대기")}
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="text-2xl font-black text-neutral-900 dark:text-white">
                {approvalSummary.pendingCount} <span className="text-sm font-normal text-neutral-500">{t("건 결재 대기")}</span>
              </div>
              <div className="text-xs text-neutral-500">
                <span>{t("빠른 전자 결재 승인 필요")}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. 창고 & 재고 위젯 (warehouse 스위치 온일 시 렌더링) */}
      {visibleWidgets.warehouse && (
        <div className="pt-2">
          <div className="flex items-center gap-2 mb-4">
            <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
              {t("스마트 창고 & 재고 실시간 대시보드")}
            </h3>
          </div>
          <InventoryTab {...inventoryTabProps} />
        </div>
      )}
    </div>
  );
}
