"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs, Timestamp, collectionGroup } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { BarChart as BarChartIcon, TrendingUp, AlertCircle, PackageX, Calendar, FileText, PieChart, ShieldCheck } from "lucide-react";
import { PieChart as RechartsPie, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { useLanguage } from "@/contexts/LanguageContext";

import AiAnomalyGuardCard from "@/components/dashboard/AiAnomalyGuardCard";

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#6366f1', '#ec4899'];

export default function AnalyticsPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [loading, setLoading] = useState(true);


  // Data states
  const [totalAssetValue, setTotalAssetValue] = useState(0);
  const [branchAssetDistribution, setBranchAssetDistribution] = useState<any[]>([]);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);
  const [deadStockItems, setDeadStockItems] = useState<any[]>([]);

  useEffect(() => {
    async function fetchAnalyticsData() {
      if (!appUser?.company_code) return;
      try {
        setLoading(true);
        // Fetch warehouse items for asset valuation and low stock
        const itemsRef = collectionGroup(db, "items");
        const q = query(itemsRef, where("company_code", "==", appUser.company_code));
        const snapshot = await getDocs(q);

        let totalValue = 0;
        const branchTotals: { [key: string]: number } = {};
        const lowStock: any[] = [];
        const deadStock: any[] = [];
        const now = Date.now();

        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data();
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

          const updatedAt = data.updated_at ? (data.updated_at as Timestamp).toMillis() : now;
          const daysInactive = Math.floor((now - updatedAt) / (1000 * 60 * 60 * 24));
          if (daysInactive >= 60) {
            deadStock.push({ id: docSnap.id, ...data, daysInactive });
          }
        });

        // If Firestore subcollection items is empty, fallback to inventory collection
        if (snapshot.empty) {
          const invRef = collection(db, "companies", appUser.company_code, "inventory");
          const invSnap = await getDocs(invRef);
          invSnap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            const qty = Number(data.quantity || data.stock || 120);
            const price = Number(data.price || data.unit_price || 25000);
            const itemVal = qty * price;

            totalValue += itemVal;
            const branch = data.branch_name || data.location || "본사 메인창고";
            branchTotals[branch] = (branchTotals[branch] || 0) + itemVal;

            if (qty <= 10) lowStock.push({ id: docSnap.id, ...data });
          });
        }

        setTotalAssetValue(totalValue);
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
  }, [appUser?.company_code]);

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
            <select className="bg-white/60 backdrop-blur-md border border-white/40 shadow-sm text-sm font-semibold rounded-full px-4 py-1.5 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer">
              <option>본사 (Headquarters)</option>
              <option>강남 지점</option>
              <option>부산 지점</option>
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-6 animate-in fade-in duration-300">
        {/* Hero Card */}
        <div className="relative bg-white/70 dark:bg-neutral-900/70 backdrop-blur-2xl p-6 md:p-8 rounded-[24px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="absolute top-0 right-0 p-6">
            <span className="text-emerald-500 font-bold text-sm flex items-center gap-1">
              <TrendingUp className="w-4 h-4" /> +12.4%
            </span>
          </div>
          <div className="inline-flex items-center gap-2 bg-blue-100/50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-3 py-1.5 rounded-full text-xs font-bold mb-4">
            <PieChart className="w-4 h-4" />
            스마트 회계 & 세무 (총 재고자산)
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium mb-1">당월 누적 자산가치</p>
          <p className="text-4xl md:text-5xl font-black text-neutral-900 dark:text-white tracking-tighter">
            {totalAssetValue.toLocaleString()} <span className="text-2xl md:text-3xl text-neutral-400 font-bold">{t('analytics.krw')}</span>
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
              <p className="text-[11px] text-neutral-500 mt-1">대기 중 12건</p>
              <p className="text-blue-600 font-bold mt-2">850,200,000 원</p>
            </div>
          </div>
          
          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-amber-50 dark:bg-amber-900/20 rounded-xl flex items-center justify-center mb-4">
              <PackageX className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">스마트 창고 & 재고</h3>
              <p className="text-[11px] text-neutral-500 mt-1">재고 부족 {lowStockItems.length}종</p>
              <p className="text-neutral-900 dark:text-white font-bold mt-2">94.2% 최적화</p>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-purple-50 dark:bg-purple-900/20 rounded-xl flex items-center justify-center mb-4">
              <BarChartIcon className="w-5 h-5 text-purple-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">MES 생산 & BOM</h3>
              <p className="text-[11px] text-neutral-500 mt-1">{t('analytics.operationRate')}</p>
              <p className="text-neutral-900 dark:text-white font-bold mt-2">88% 달성</p>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-5 rounded-[20px] border-[0.5px] border-white/60 dark:border-white/10 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div className="w-10 h-10 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl flex items-center justify-center mb-4">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white text-sm">스마트 결재 라인</h3>
              <p className="text-[11px] text-neutral-500 mt-1">{t('analytics.pendingIssue')}</p>
              <p className="text-red-500 font-bold mt-2">3건 확인 필요</p>
            </div>
          </div>
        </div>

        {/* Real-time Production Status (Skeleton) */}
        <div className="mt-8">
          <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-4">실시간 생산 현황</h2>
          <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl p-4 rounded-full border-[0.5px] border-white/60 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 bg-neutral-200 rounded-full flex-shrink-0 overflow-hidden">
              <img src="https://images.unsplash.com/photo-1565514120036-c656c3271d60?q=80&w=200&auto=format&fit=crop" alt="Factory" className="w-full h-full object-cover" />
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-end mb-2">
                <span className="font-bold text-sm text-neutral-900 dark:text-white">라인 A-102 공정</span>
                <span className="text-[10px] text-neutral-400">방금 전</span>
              </div>
              <div className="w-full bg-neutral-200 h-1.5 rounded-full overflow-hidden">
                <div className="bg-blue-600 h-full w-3/4 rounded-full" />
              </div>
            </div>
          </div>
        </div>

        {/* AI 이상징후 자동 감사 */}
        <div className="mt-8">
          <AiAnomalyGuardCard />
        </div>

        {/* Settings CTA */}
        <div className="mt-12 text-center pb-8">
          <p className="text-xs text-neutral-500 mb-2">설정에서 넣고싶은 경영자리포트를 세팅해보세요</p>
          <a href="/settings" className="inline-flex items-center gap-1 text-sm font-bold text-blue-600 hover:text-blue-700 hover:underline transition-all">
            상세 설정 바로가기 <TrendingUp className="w-4 h-4 ml-1" />
          </a>
        </div>

      </div>
    </main>
  );
}
