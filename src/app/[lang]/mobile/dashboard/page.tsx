"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { 
  Bell, 
  TrendingUp, 
  Package, 
  Users, 
  Factory, 
  FileText, 
  ShieldCheck, 
  ChevronRight,
  ArrowUpRight,
  Sparkles,
  Zap,
  CheckCircle2,
  AlertCircle,
  Plus
} from "lucide-react";
import MobileHeaderLogo from "@/components/mobile/MobileHeaderLogo";
import MobileAttendanceWidget from "@/components/mobile/MobileAttendanceWidget";
import { 
  MobileQuickExpenseModal, 
  MobileStockInOutModal, 
  MobileClockInModal 
} from "@/components/mobile/MobileQuickActionModals";
import { collection, query, where, getDocs, doc, getDoc, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";

export default function MobileDashboardPage() {
  const { t, formatCurrency } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const { accumRevenue, netIncome, expectedReceivables, loading: financeLoading } = useFinanceDashboard();
  
  const [mounted, setMounted] = useState(false);
  const [activeProduction, setActiveProduction] = useState<{ name: string; progress: number } | null>(null);
  
  // 빠른 작업 인라인 모달 상태
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [isClockInModalOpen, setIsClockInModalOpen] = useState(false);

  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    sales: true,
    warehouse: true,
    mes: true,
    approval: true,
    production: true,
    quickActions: true,
    recentAlerts: true
  });

  useEffect(() => {
    setMounted(true);
    
    const fetchDashboardData = async () => {
      if (!appUser?.uid || !appUser?.company_code) return;
      
      try {
        // Fetch widget settings
        const userRef = doc(db, "Users", appUser.uid);
        const userSnap = await getDoc(userRef).catch(() => null);
        if (userSnap && userSnap.exists() && userSnap.data().dashboard_widgets) {
          setVisibleWidgets(prev => ({ ...prev, ...userSnap.data().dashboard_widgets }));
        }
      } catch (e) {}

      try {
        // Fetch active production order (복합 인덱스 필요 없는 인메모리 정렬로 수술 수정)
        const prodRef = collection(db, "Companies", appUser.company_code, "ProductionOrders");
        const q = query(prodRef, where("status", "==", "생산중"), limit(10));
        const prodSnap = await getDocs(q).catch(() => null);
        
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

  const displayRank = appUser?.rank || (appUser?.role === "master" ? "대표" : "")

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 pb-24 font-jakarta selection:bg-blue-200">
      
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/80 dark:bg-neutral-950/80 backdrop-blur-xl px-5 py-3 flex items-center justify-between border-b border-neutral-200/50 dark:border-neutral-800">
        <MobileHeaderLogo />
        <div className="flex items-center gap-2">
          <Link href={`/${lang}/mobile/notifications`} prefetch={false} className="p-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full">
            <Bell className="w-5 h-5" />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-5 pt-4 space-y-6">
        
        {/* Welcome Section */}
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

        {/* 1-Tap Realtime Attendance Widget */}
        <MobileAttendanceWidget />

        {/* AI Quick Insight Banner */}
        <div className="relative overflow-hidden bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 rounded-3xl p-5 text-white shadow-xl shadow-blue-500/10">
          <div className="absolute -right-4 -bottom-4 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-2 text-blue-200 text-xs font-bold mb-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>AI 경영 브리핑</span>
          </div>
          <p className="text-sm font-bold leading-relaxed mb-3">
            {accumRevenue > 0 
              ? `당월 누적 매출 ₩${accumRevenue.toLocaleString()} 달성 중. `
              : `이번 달 매출 데이터가 아직 집계되지 않았습니다. `}
            {expectedReceivables > 0 
              ? `예상 미수금 ₩${expectedReceivables.toLocaleString()} 회수가 시급합니다.`
              : `현재 미수금 없이 정상적으로 관리되고 있습니다.`}
          </p>
          <Link href={`/${lang}/finance`} prefetch={false} className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/20 hover:bg-white/30 backdrop-blur-md px-3.5 py-1.5 rounded-full transition-colors">
            <span>자세히 보기</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Finance KPI Cards */}
        {visibleWidgets.finance && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">재무 현황</h2>
              <Link href={`/${lang}/finance`} prefetch={false} className="text-xs font-bold text-blue-600 flex items-center">
                전체보기 <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-1">
                <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-semibold">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                  <span>당월 매출</span>
                </div>
                <p className="text-lg font-black text-neutral-900 dark:text-white">
                  ₩{accumRevenue.toLocaleString()}
                </p>
              </div>

              <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-1">
                <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-semibold">
                  <FileText className="w-4 h-4 text-blue-500" />
                  <span>순이익</span>
                </div>
                <p className="text-lg font-black text-neutral-900 dark:text-white">
                  ₩{netIncome.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Active Production Line */}
        {visibleWidgets.production && activeProduction && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">실시간 생산 라인</h2>
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Factory className="w-5 h-5 text-indigo-500" />
                  <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200">
                    {activeProduction.name}
                  </span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 rounded-full">
                  {activeProduction.progress}%
                </span>
              </div>
              <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-500" 
                  style={{ width: `${activeProduction.progress}%` }} 
                />
              </div>
            </div>
          </div>
        )}

        {/* Mobile ERP Hub Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">
              {t('nav.erpModules')}
            </h2>
            <span className="text-xs font-semibold text-neutral-400">
              {t('모바일 최적화')}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {/* 1. 재무 (Finance) */}
            <Link 
              href={`/${lang}/finance/journal-entries`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-blue-300"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-1.5">
                <TrendingUp className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.finance')}
              </span>
            </Link>

            {/* 2. 인사 (HR) */}
            <Link 
              href={`/${lang}/hr`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-emerald-300"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-1.5">
                <Users className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.hr')}
              </span>
            </Link>

            {/* 3. 영업 (Sales) */}
            <Link 
              href={`/${lang}/orders/sales-orders`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-indigo-300"
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-1.5">
                <FileText className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.sales')}
              </span>
            </Link>

            {/* 4. 생산 (Production) */}
            <Link 
              href={`/${lang}/production/orders`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-purple-300"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-1.5">
                <Factory className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.production')}
              </span>
            </Link>

            {/* 5. 전자결재 (Approval) */}
            <Link 
              href={`/${lang}/approval`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-amber-300"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-1.5">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.approval')}
              </span>
            </Link>

            {/* 6. 창고·재고 (Warehouse) */}
            <Link 
              href={`/${lang}/warehouse`} 
              prefetch={false} 
              className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-rose-300"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1.5">
                <Package className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
                {t('mod.warehouse')}
              </span>
            </Link>
          </div>
        </div>

        {/* Quick Actions Grid */}
        {visibleWidgets.quickActions && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">{t('빠른 작업')}</h2>
            <div className="grid grid-cols-4 gap-2">
              <button 
                onClick={() => setIsExpenseModalOpen(true)} 
                className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Zap className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('지출/기안')}</span>
              </button>

              <button 
                onClick={() => setIsStockModalOpen(true)} 
                className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('입출고')}</span>
              </button>

              <button 
                onClick={() => setIsClockInModalOpen(true)} 
                className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('출퇴근')}</span>
              </button>

              <Link href={`/${lang}/mobile/settings`} prefetch={false} className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('설정')}</span>
              </Link>
            </div>
          </div>
        )}

        {/* 인라인 모바일 빠른 작업 모달 3종 */}
        <MobileQuickExpenseModal
          isOpen={isExpenseModalOpen}
          onClose={() => setIsExpenseModalOpen(false)}
        />
        <MobileStockInOutModal
          isOpen={isStockModalOpen}
          onClose={() => setIsStockModalOpen(false)}
        />
        <MobileClockInModal
          isOpen={isClockInModalOpen}
          onClose={() => setIsClockInModalOpen(false)}
        />

      </main>
    </div>
  );
}
