"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_MARGIN_DATA, DEMO_ACCUM_REVENUE, DEMO_EXPECTED_RECEIVABLES } from "@/lib/demoData";
import { hasPermission } from "@/utils/permissions";
import { useQuery } from "@tanstack/react-query";

export interface MonthlyMargin {
  monthStr: string; // "YYYY-MM"
  month: string; // t('date.month.X')
  revenue: number;
  cogs: number;
  margin: number;
}

export function useFinanceDashboard() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();

  const { data, isLoading: queryLoading } = useQuery({
    queryKey: ["financeDashboard", appUser?.company_code],
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      if (!appUser?.company_code) return null;
      const cc = appUser.company_code;

      // 1. Calculate the past 6 months (5 past + 1 current)
      const months: { year: number, month: number, str: string }[] = [];
      const today = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        months.push({ year: yyyy, month: d.getMonth() + 1, str: `${yyyy}-${mm}` });
      }

      const pastMonths = months.slice(0, 5);
      const currentMonth = months[5];

      // 2. Fetch past 5 months from finance_snapshots (Fail-safe wrapper)
      let failCount = 0;
      const snapshotPromises = pastMonths.map(async (m) => {
        try {
          const snapRef = doc(db, `Companies/${cc}/finance_snapshots`, m.str);
          const snap = await getDoc(snapRef).catch(() => null);
          if (snap && snap.exists()) {
            return { ...snap.data(), str: m.str };
          }
        } catch (e) {
          console.warn(`[FINANCE_DASHBOARD_WARN] Snapshot fetch failed for ${m.str}:`, e);
          failCount++;
        }
        return { revenue: 0, expenses: 0, str: m.str };
      });
      const snapshots = await Promise.all(snapshotPromises);
      if (failCount > 0) {
        toast.error(`재무 스냅샷 ${failCount}개월치 로드 실패`);
      }
      
      const monthlyData: Record<string, { rev: number, cog: number }> = {};
      snapshots.forEach(s => {
        monthlyData[s.str] = { rev: s.revenue || 0, cog: s.expenses || 0 };
      });

      // 3. Fetch ONLY current month's transactions in real-time (Fail-safe wrapper)
      const startDay = `${currentMonth.str}-01`;
      const endDay = `${currentMonth.str}-31`;

      let currentCogs = 0;
      let currentRev = 0;
      let currentMonthExpected = 0;

      try {
        const expQuery = query(collection(db, "Companies", cc, "Expenses"), where("date", ">=", startDay), where("date", "<=", endDay));
        const revQuery = query(collection(db, "Companies", cc, "clientReceivables"), where("dueDate", ">=", startDay), where("dueDate", "<=", endDay));
        
        const [expSnap, revSnap] = await Promise.all([
          getDocs(expQuery).catch(() => null),
          getDocs(revQuery).catch(() => null)
        ]);
        
        if (expSnap && !expSnap.empty) {
          expSnap.docs.forEach(d => currentCogs += Number(d.data().amount || 0));
        }

        if (revSnap && !revSnap.empty) {
          revSnap.docs.forEach(d => {
            const amt = Number(d.data().amount || 0);
            currentRev += amt;
            if (d.data().status !== 'PAID') currentMonthExpected += amt;
          });
        }
      } catch (err) {
        console.warn("[FINANCE_DASHBOARD_WARN] Real-time queries failed:", err);
        toast.error("재무 실시간 거래내역 로드 실패");
      }

      monthlyData[currentMonth.str] = { rev: currentRev, cog: currentCogs };

      // 4. Build chart data & KPI
      const chartData: MonthlyMargin[] = months.map(m => {
        const rev = monthlyData[m.str]?.rev || 0;
        const cog = monthlyData[m.str]?.cog || 0;
        const margin = rev > 0 ? Number(((rev - cog) / rev * 100).toFixed(1)) : 0;
        return {
          monthStr: m.str,
          month: t(`date.month.${m.month}`) || `${m.month}월`,
          revenue: rev,
          cogs: cog,
          margin: margin
        };
      });

      const currentNetIncome = Math.floor(currentRev - currentCogs);
      const lastMonthData = monthlyData[pastMonths[4].str] || { rev: 0, cog: 0 };
      const lastMonthNetIncome = Math.floor(lastMonthData.rev - lastMonthData.cog);
      
      let netIncomeGrowthRate: number | null = null;
      if (lastMonthData.rev > 0 || lastMonthData.cog > 0) {
        if (lastMonthNetIncome === 0) {
           netIncomeGrowthRate = currentNetIncome > 0 ? 100 : 0;
        } else {
           netIncomeGrowthRate = ((currentNetIncome - lastMonthNetIncome) / Math.abs(lastMonthNetIncome)) * 100;
        }
      }

      return {
        chartData,
        expectedReceivables: currentMonthExpected,
        accumRevenue: currentRev,
        netIncome: currentNetIncome,
        netIncomeGrowthRate
      };
    },
    enabled: !!appUser?.company_code,
  });

  return {
    marginData:          isDemoMode ? DEMO_MARGIN_DATA : (data?.chartData || []),
    expectedReceivables: isDemoMode ? DEMO_EXPECTED_RECEIVABLES : (data?.expectedReceivables || 0),
    accumRevenue:        isDemoMode ? DEMO_ACCUM_REVENUE : (data?.accumRevenue || 0),
    netIncome:           isDemoMode ? (DEMO_ACCUM_REVENUE - DEMO_MARGIN_DATA[DEMO_MARGIN_DATA.length - 1].cogs) : (data?.netIncome || 0),
    netIncomeGrowthRate: data?.netIncomeGrowthRate ?? null,
    loading:             isDemoMode ? false : queryLoading,
    canWriteFinance:     hasPermission(appUser, 'canWriteFinance', appUser?.companyDefaultWriteRank),
  };
}
