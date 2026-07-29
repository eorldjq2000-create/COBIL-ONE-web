"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_MARGIN_DATA, DEMO_ACCUM_REVENUE, DEMO_EXPECTED_RECEIVABLES } from "@/lib/demoData";
import { hasPermission } from "@/utils/permissions";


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
  const [loading, setLoading] = useState(true);

  
  const [marginData, setMarginData] = useState<MonthlyMargin[]>([]);
  const [expectedReceivables, setExpectedReceivables] = useState(0);
  const [accumRevenue, setAccumRevenue] = useState(0);
  
  const loadDashboardData = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    const cc = appUser.company_code;

    try {
      // 1. Calculate the past 6 months
      const months: { year: number, month: number, str: string }[] = [];
      const today = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        months.push({ year: yyyy, month: d.getMonth() + 1, str: `${yyyy}-${mm}` });
      }

      const startDate = `${months[0].str}-01`;
      const endDate = `${months[5].str}-31`;

      // 2. Fetch Expenses for the past 6 months
      const expQuery = query(
        collection(db, "Companies", cc, "Expenses"),
        where("date", ">=", startDate),
        where("date", "<=", endDate)
      );
      const expSnap = await getDocs(expQuery);
      
      const monthlyCogs: Record<string, number> = {};
      months.forEach(m => monthlyCogs[m.str] = 0);
      
      expSnap.docs.forEach(doc => {
        const data = doc.data();
        const ym = data.date.slice(0, 7);
        if (monthlyCogs[ym] !== undefined) {
          monthlyCogs[ym] += Number(data.amount || 0);
        }
      });

      // 3. Fetch Revenue (using clientReceivables)
      const revQuery = query(
        collection(db, "Companies", cc, "clientReceivables"),
        where("dueDate", ">=", startDate),
        where("dueDate", "<=", endDate)
      );
      const revSnap = await getDocs(revQuery);

      const monthlyRev: Record<string, number> = {};
      months.forEach(m => monthlyRev[m.str] = 0);
      let currentMonthExpected = 0;

      revSnap.docs.forEach(doc => {
        const data = doc.data();
        const ym = data.dueDate.slice(0, 7);
        const amt = Number(data.amount || 0);
        if (monthlyRev[ym] !== undefined) {
          monthlyRev[ym] += amt;
        }
        if (ym === months[5].str && data.status !== 'PAID') {
          currentMonthExpected += amt;
        }
      });

      // 4. Build chart data
      const chartData: MonthlyMargin[] = months.map(m => {
        const rev = monthlyRev[m.str];
        const cog = monthlyCogs[m.str];
        const margin = rev > 0 ? Number(((rev - cog) / rev * 100).toFixed(1)) : 0;
        return {
          monthStr: m.str,
          month: t(`date.month.${m.month}`) || `${m.month}월`,
          revenue: rev,
          cogs: cog,
          margin: margin
        };
      });

      setMarginData(chartData);
      setExpectedReceivables(currentMonthExpected);
      setAccumRevenue(monthlyRev[months[5].str]); // Current month total revenue
      
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, t]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  return {
    marginData:          isDemoMode ? DEMO_MARGIN_DATA : marginData,
    expectedReceivables: isDemoMode ? DEMO_EXPECTED_RECEIVABLES : expectedReceivables,
    accumRevenue:        isDemoMode ? DEMO_ACCUM_REVENUE : accumRevenue,
    loading:             isDemoMode ? false : loading,
    canWriteFinance:     hasPermission(appUser, 'canWriteFinance', appUser?.companyDefaultWriteRank),
  };
}

