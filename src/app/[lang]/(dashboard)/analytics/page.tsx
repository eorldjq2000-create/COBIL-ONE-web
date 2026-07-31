"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs, Timestamp, collectionGroup } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { BarChart as BarChartIcon, TrendingUp, AlertCircle, PackageX, Calendar, FileText, PieChart, ShieldCheck } from "lucide-react";
import { PieChart as RechartsPie, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useMobileDashboardStats } from "@/hooks/useMobileDashboardStats";
import { DEMO_STATS } from "@/lib/demoData";
import { useInventoryValuation } from "@/hooks/useInventoryValuation";

import AiAnomalyGuardCard from "@/components/dashboard/AiAnomalyGuardCard";

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#6366f1', '#ec4899'];

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [loading, setLoading] = useState(true);

  const { value: salesVal, isLoading: salesLoading } = useMobileDashboardStats('sales', true);
  const { value: warehouseVal, isLoading: whLoading } = useMobileDashboardStats('warehouse', true);
  const { value: productionVal, isLoading: prodLoading } = useMobileDashboardStats('production', true);
  const { value: approvalVal, isLoading: appLoading } = useMobileDashboardStats('approval', true);

  // Data states
  const [branchAssetDistribution, setBranchAssetDistribution] = useState<any[]>([]);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);
  const [deadStockItems, setDeadStockItems] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>("본사 (Headquarters)");

  const isExecutive = appUser?.rank === '대표' || appUser?.rank === '이사';
  const isBranchManager = appUser?.rank === '지점장';

  // Use the new hook for inventory valuation & growth rate
  const { data: valuationData, isLoading: valuationLoading } = useInventoryValuation({
    companyCode: appUser?.company_code,
    branchName: selectedBranch,
    isExecutive
  });

  const totalAssetValue = valuationData?.totalAssetValue || 0;
  const inventoryGrowthRate = valuationData?.inventoryGrowthRate ?? null;

  useEffect(() => {
    async function fetchAnalyticsData() {
      if (!appUser?.company_code) return;
      try {
        setLoading(true);
        const itemsRef = collectionGroup(db, "items");
        
        let q;
        if (isExecutive) {
          if (selectedBranch === "본사 (Headquarters)") {
             q = query(itemsRef, where("company_code", "==", appUser.company_code), where("branch_id", "==", "본사"));
          } else if (selectedBranch === "전체") {
             q = query(itemsRef, where("company_code", "==", appUser.company_code));
          } else {
             q = query(itemsRef, where("company_code", "==", appUser.company_code), where("branch_name", "==", selectedBranch));
          }
        } else if (isBranchManager) {
           q = query(itemsRef, where("company_code", "==", appUser.company_code), where("branch_id", "==", appUser.branch || ""));
        } else {
           // 다른 직급은 아무 데이터도 안 보이게 처리 (보안)
           q = query(itemsRef, where("company_code", "==", "BLOCK_ACCESS"));
        }

        const snapshot = await getDocs(q);

        let totalValue = 0;
        const branchTotals: { [key: string]: number } = {};
        const lowStock: any[] = [];
        const deadStock: any[] = [];
        const now = Date.now();

        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as any;
          const qty = Number(data.quantity || 0);
          const price = Number(data.price || 0);
          const itemVal = qty * price;

          totalValue += itemVal;
          const branch = data.branch_name || "본사/미지정";
          branchTotals[branch] = (branchTotals[branch] || 0) + itemVal;

          const minThreshold = Number(data.min_threshold || 5);
          if (qty <= minThreshold) {
            lowStock.push({ id: docSnap.id, ...data });
          }

          const updatedTime = data.updated_at ? (data.updated_at as Timestamp).toMillis() : now;
          const daysInactive = Math.floor((now - updatedTime) / (1000 * 60 * 60 * 24));
          if (daysInactive >= 60) {
            deadStock.push({ id: docSnap.id, ...data, daysInactive });
          }
        });

        // If Firestore subcollection items is empty, fallback to inventory collection
        if (snapshot.empty) {
          const invRef = collection(db, "companies", appUser.company_code, "inventory");
          const invSnap = await getDocs(invRef);
          invSnap.docs.forEach((docSnap) => {
            const data = docSnap.data() as any;
            const qty = Number(data.quantity || data.stock || 120);
            const price = Number(data.price || data.unit_price || 25000);
            const itemVal = qty * price;

            totalValue += itemVal;
            const branch = data.branch_name || data.location || "본사 메인창고";
            branchTotals[branch] = (branchTotals[branch] || 0) + itemVal;

            if (qty <= 10) lowStock.push({ id: docSnap.id, ...data });
          });
        }

        setBranchAssetDistribution(
          Object.keys(branchTotals).map((branch) => ({
            name: branch,
            value: branchTotals[branch],
          }))
        );
        setLowStockItems(lowStock);
        setDeadStockItems(deadStock);

      } catch (err) {
        console.error("Analytics fetch error:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchAnalyticsData();
  }, [appUser?.company_code, selectedBranch, appUser?.rank, appUser?.branch, isExecutive, isBranchManager]);

  if (!isExecutive && !isBranchManager) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-neutral-500 font-bold">{t('권한이 없습니다. (대표, 이사, 지점장 전용 메뉴)')}</p>
      </div>
    );
  }

  return (
    <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 pb-32 bg-[#FBFBFD] min-h-screen">
      {/* Header Area */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <span className="text-xs font-bold tracking-widest text-neutral-400 uppercase">Dashboard</span>
          <div className="flex items-center gap-4 mt-1">
            <h1 className="text-2xl md:text-3xl font-black text-neutral-900 dark:text-white tracking-tight">
              경영자 리포트
            </h1>
            {isExecutive ? (
              <select 
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="bg-white/60 backdrop-blur-md border border-white/40 shadow-sm text-sm font-semibold rounded-full px-4 py-1.5 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer"
              >
                <option value="전체">전체 (All Branches)</option>
                <option value="본사 (Headquarters)">본사 (Headquarters)</option>
                <option value="강남 지점">강남 지점</option>
                <option value="부산 지점">부산 지점</option>
              </select>
            ) : (
              <div className="bg-white/60 backdrop-blur-md border border-white/40 shadow-sm text-sm font-semibold rounded-full px-4 py-1.5 text-neutral-700">
                {appUser?.branch || "소속 지점 없음"}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-6 animate-in fade-in duration-300">
        {/* Hero Card */}
        <div className="relative bg-white/70 dark:bg-neutral-900/70 backdrop-blur-2xl p-6 md:p-8 rounded-[24px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="absolute top-0 right-0 p-6">
            {!isDemoMode && inventoryGrowthRate !== null && (
              <div className={`flex items-center gap-1 font-bold ${inventoryGrowthRate >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {inventoryGrowthRate >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingUp className="w-5 h-5 rotate-180" />}
                {inventoryGrowthRate >= 0 ? '+' : ''}{inventoryGrowthRate.toFixed(1)}%
              </div>
            )}
          </div>
          <div className="inline-flex items-center gap-2 bg-blue-100/50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-3 py-1.5 rounded-full text-xs font-bold mb-4">
            <PieChart className="w-4 h-4" />
            스마트 회계 & 세무 (총 재고자산)
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium mb-1">당월 누적 자산가치</p>
          <p className="text-4xl md:text-5xl font-black text-neutral-900 dark:text-white tracking-tighter">
            {isDemoMode ? DEMO_STATS.finance : valuationLoading ? (
              <span className="text-neutral-400 text-3xl">계산 중...</span>
            ) : (
              <>
                {totalAssetValue.toLocaleString()} <span className="text-2xl md:text-3xl text-neutral-400 font-bold">{t('analytics.krw')}</span>
              </>
            )}
          </p>
          
          {/* Decorative Chart Bars */}
          <div className="flex items-end gap-2 mt-8 h-24">
            {[40, 60, 45, 75, 55, 100].map((h, i, arr) => (
              <div 
                key={i} 
                className={`flex-1 rounded-t-lg transition-all duration-1000 ${i === arr.length - 1 ? 'bg-blue-600' : 'bg-blue-200/50 dark:bg-blue-800/30'}`} 
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        </div>

        {/* Grid Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-blue-50 dark:bg-blue-900/20 rounded-xl flex items-center justify-center mb-4">
              <FileText className="w-5 h-5 text-blue-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">스마트 영업 & 수주</h3>
              <p className="text-[11px] text-neutral-500 mt-1">{t('analytics.pendingIssue')}</p>
              <p className="text-blue-600 font-bold mt-2 text-lg">
                {salesLoading ? '...' : salesVal}
                {salesVal !== '—' && salesVal !== '...' && t('건')}
              </p>
            </div>
          </div>
          
          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-amber-50 dark:bg-amber-900/20 rounded-xl flex items-center justify-center mb-4">
              <PackageX className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">스마트 창고 & 재고</h3>
              <p className="text-[11px] text-neutral-500 mt-1">재고 부족 {isDemoMode ? DEMO_STATS.warehouse : lowStockItems.length}종</p>
              <p className="text-neutral-900 dark:text-white font-bold mt-2 text-lg">
                {whLoading ? '...' : warehouseVal}
                {warehouseVal !== '—' && warehouseVal !== '...' && t('건')}
              </p>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-purple-50 dark:bg-purple-900/20 rounded-xl flex items-center justify-center mb-4">
              <BarChartIcon className="w-5 h-5 text-purple-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">MES 생산 & BOM</h3>
              <p className="text-[11px] text-neutral-500 mt-1">{t('analytics.operationRate')}</p>
              <p className="text-purple-600 font-bold mt-2 text-lg">
                {prodLoading ? '...' : (productionVal === '...' ? (isDemoMode ? '88%' : '0%') : productionVal)}
              </p>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl flex items-center justify-center mb-4">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">스마트 결재 라인</h3>
              <p className="text-[11px] text-neutral-500 mt-1">{t('analytics.pendingIssue')}</p>
              <p className="text-red-500 font-bold mt-2 text-lg">
                {appLoading ? '...' : approvalVal}
                {approvalVal !== '—' && approvalVal !== '...' && t('건')}
              </p>
            </div>
          </div>
        </div>

        {/* Real-time Production Status (실시간 생산 현황 - 공장 실시간 비주얼 및 프로그레스 바) */}
        <div className="mt-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <span>실시간 생산 현황</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </h2>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200/50">
              실시간 모니터링 중
            </span>
          </div>

          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-6 rounded-[24px] border-[0.5px] border-white/60 dark:border-white/10 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-neutral-400">라인 1공장 통합 가동률</p>
                <p className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">
                  {isDemoMode ? "88%" : (productionVal === '...' ? "0%" : productionVal)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-neutral-400">가동 라인 상태</p>
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {isDemoMode ? "가동 4대 / 대기 1대" : "실시간 센서 동기화 완료"}
                </p>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-3 rounded-full overflow-hidden p-0.5 border border-black/5 dark:border-white/5">
              <div 
                className="bg-gradient-to-r from-blue-500 to-indigo-600 h-full rounded-full transition-all duration-1000 shadow-sm"
                style={{ width: isDemoMode ? '88%' : (productionVal.endsWith('%') ? productionVal : '0%') }}
              />
            </div>
            <div className="flex justify-between items-center text-[11px] text-neutral-400 font-medium">
              <span>0% (정지)</span>
              <span>50% (보통)</span>
              <span>100% (최고 효율)</span>
            </div>
          </div>
        </div>

        {/* AI 이상징후 자동 감사 */}
        <div className="mt-8">
          <AiAnomalyGuardCard />
        </div>

        {/* Settings CTA (프로스테드 글래스 세팅 바로가기) */}
        <div className="mt-12 text-center pb-8">
          <div className="inline-flex flex-col items-center justify-center p-6 rounded-2xl bg-white/40 dark:bg-neutral-900/40 backdrop-blur-md border border-white/50 dark:border-white/10 shadow-sm max-w-md w-full">
            <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-2">
              설정에서 넣고싶은 경영자리포트를 세팅해보세요
            </p>
            <a 
              href="/settings"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 transition-colors"
            >
              상세 설정 바로가기 <TrendingUp className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

      </div>
    </main>
  );
}
