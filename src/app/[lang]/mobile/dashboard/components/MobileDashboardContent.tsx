"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { Bell } from "lucide-react";
import MobileHeaderLogo from "@/components/mobile/MobileHeaderLogo";
import MobileAttendanceWidget from "@/components/mobile/MobileAttendanceWidget";
import { collection, query, where, getDocs, doc, getDoc, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getScopedDocs } from "@/lib/branch/clientScope";
import { MobileAiBriefingBanner } from "./MobileAiBriefingBanner";
import { MobileFinanceKpiCards } from "./MobileFinanceKpiCards";
import { MobileProductionWidget } from "./MobileProductionWidget";
import { MobileErpGrid } from "./MobileErpGrid";
import { MobileQuickActionsGrid } from "./MobileQuickActionsGrid";

export default function MobileDashboardContent() {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const { accumRevenue, netIncome, expectedReceivables } = useFinanceDashboard();
  
  const [mounted, setMounted] = useState(false);
  const [activeProduction, setActiveProduction] = useState<{ name: string; progress: number } | null>(null);
  
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [isClockInModalOpen, setIsClockInModalOpen] = useState(false);

  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    production: true,
    quickActions: true
  });

  useEffect(() => {
    setMounted(true);
    
    const fetchDashboardData = async () => {
      if (!appUser?.uid || !appUser?.company_code) return;
      
      try {
        const userRef = doc(db, "Users", appUser.uid);
        const userSnap = await getDoc(userRef).catch(() => null);
        if (userSnap && userSnap.exists() && userSnap.data().dashboard_widgets) {
          setVisibleWidgets(prev => ({ ...prev, ...userSnap.data().dashboard_widgets }));
        }
      } catch {}

      try {
        const prodRef = collection(db, "Companies", appUser.company_code, "ProductionOrders");
        const q = query(prodRef, where("status", "==", "생산중"), limit(10));
        const prodSnap = await getScopedDocs(q, { limit: 10 }).catch(() => null);
        
        if (prodSnap && !prodSnap.empty) {
          const sortedDocs = [...prodSnap.docs].sort((a, b) => {
            const aDate = a.data().start_date || '';
            const bDate = b.data().start_date || '';
            return bDate.localeCompare(aDate);
          });
          const pData = sortedDocs[0].data();
          const planned = Number(pData.planned_quantity || 1);
          const actual = Number(pData.actual_quantity || 0);
          const progress = Math.min(100, Math.round((actual / planned) * 100));
          setActiveProduction({ name: pData.order_name || pData.product_name || "생산 라인", progress });
        }
      } catch (prodErr) {
        console.warn("[MOBILE_DASHBOARD_WARN] 생산 현황 조회 우회:", prodErr);
      }
    };
    
    fetchDashboardData();
  }, [appUser?.uid, appUser?.company_code]);

  if (!mounted) return null;

  const displayRank = appUser?.rank || (appUser?.role === "master" ? "대표" : "");

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 pb-24 font-jakarta selection:bg-blue-200">
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/80 dark:bg-neutral-950/80 backdrop-blur-xl px-5 py-3 flex items-center justify-between border-b border-neutral-200/50 dark:border-neutral-800">
        <MobileHeaderLogo />
        <div className="flex items-center gap-2">
          <Link href={`/${lang}/mobile/notifications`} prefetch={false} className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full">
            <Bell className="w-5 h-5" />
          </Link>
        </div>
      </header>

      <main className="px-5 pt-4 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-bold tracking-wider text-blue-600 dark:text-blue-400 uppercase">
              {appUser?.company_name || "COBIL-ONE ERP"}
            </span>
            <h1 className="text-2xl font-black tracking-tight text-neutral-900 dark:text-white">
              {appUser?.user_name || "사용자"}{displayRank ? ` ${displayRank}` : ""}님 👋
            </h1>
          </div>
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center font-bold text-sm shadow-md shadow-blue-500/20">
            {appUser?.user_name?.slice(0, 1) || "U"}
          </div>
        </div>

        <MobileAttendanceWidget />

        <MobileAiBriefingBanner
          accumRevenue={accumRevenue}
          expectedReceivables={expectedReceivables}
          lang={lang}
        />

        {visibleWidgets.finance && (
          <MobileFinanceKpiCards
            accumRevenue={accumRevenue}
            netIncome={netIncome}
            lang={lang}
          />
        )}

        {visibleWidgets.production && activeProduction && (
          <MobileProductionWidget activeProduction={activeProduction} />
        )}

        <MobileErpGrid lang={lang} t={t} />

        {visibleWidgets.quickActions && (
          <MobileQuickActionsGrid
            lang={lang}
            isExpenseModalOpen={isExpenseModalOpen}
            isStockModalOpen={isStockModalOpen}
            isClockInModalOpen={isClockInModalOpen}
            setIsExpenseModalOpen={setIsExpenseModalOpen}
            setIsStockModalOpen={setIsStockModalOpen}
            setIsClockInModalOpen={setIsClockInModalOpen}
            t={t}
          />
        )}
      </main>
    </div>
  );
}
