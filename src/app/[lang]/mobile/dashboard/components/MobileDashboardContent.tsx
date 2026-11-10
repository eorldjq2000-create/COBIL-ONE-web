"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { Bell } from "lucide-react";
import MobileHeaderLogo from "@/components/mobile/MobileHeaderLogo";
import MobileAttendanceWidget from "@/components/mobile/MobileAttendanceWidget";
import { v2Fetch } from "@/lib/v2/client";
import { MobileAiBriefingBanner } from "./MobileAiBriefingBanner";
import { MobileFinanceKpiCards } from "./MobileFinanceKpiCards";
import { MobileProductionWidget } from "./MobileProductionWidget";
import { MobileErpGrid } from "./MobileErpGrid";
import { MobileQuickActionsGrid } from "./MobileQuickActionsGrid";

interface AnalyticsResponse {
  sales?: { month_total: string; month_count: number };
  expenses?: { month_total: string; month_count: number };
  production?: { in_progress: number; total: number; pct: number };
  approvals?: { pending: number };
}

export default function MobileDashboardContent() {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const userUid = appUser?.uid;

  const [mounted, setMounted] = useState(false);
  const [accumRevenue, setAccumRevenue] = useState(0);
  const [netIncome, setNetIncome] = useState(0);
  const [expectedReceivables, setExpectedReceivables] = useState(0);
  const [activeProduction, setActiveProduction] = useState<{ name: string; progress: number } | null>(null);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [isClockInModalOpen, setIsClockInModalOpen] = useState(false);

  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    production: true,
    quickActions: true,
  });

  const fetchDashboardData = useCallback(async () => {
    if (!companyCode || !userUid) return;

    try {
      const data = await v2Fetch<AnalyticsResponse>("/api/v2/analytics/dashboard", {
        companyId: companyCode,
      });

      if (data) {
        const salesTotal = Number(data.sales?.month_total || 0);
        const expTotal = Number(data.expenses?.month_total || 0);
        setAccumRevenue(salesTotal);
        setNetIncome(salesTotal - expTotal);
        setExpectedReceivables(0);

        if (data.production && data.production.in_progress > 0) {
          setActiveProduction({
            name: "스마트 생산 라인",
            progress: data.production.pct,
          });
        } else {
          setActiveProduction(null);
        }
      }
    } catch (err) {
      console.warn("[MOBILE_DASHBOARD_WARN] 대시보드 지표 조회 우회:", err);
    }
  }, [companyCode, userUid]);

  useEffect(() => {
    setMounted(true);
    void fetchDashboardData();
  }, [fetchDashboardData]);

  if (!mounted) return null;

  const displayRank = appUser?.rank || (appUser?.role === "master" ? "대표" : "");

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 pb-24 font-jakarta selection:bg-blue-200">
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/80 dark:bg-neutral-950/80 backdrop-blur-xl px-5 py-3 flex items-center justify-between border-b border-neutral-200/50 dark:border-neutral-800">
        <MobileHeaderLogo />
        <div className="flex items-center gap-2">
          <Link
            href={`/${lang}/mobile/notifications`}
            prefetch={false}
            className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full"
          >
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
              {appUser?.user_name || "사용자"}
              {displayRank ? ` ${displayRank}` : ""}님 👋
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
