"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import type { MonthlyMargin } from "./finance/types";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_MARGIN_DATA, DEMO_ACCUM_REVENUE, DEMO_EXPECTED_RECEIVABLES } from "@/lib/demoData";
import { hasPermission } from "@/utils/permissions";
import { useQuery } from "@tanstack/react-query";
import { v2AuthFetch } from "@/lib/v2/authFetch";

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

      const months: { year: number; month: number; str: string }[] = [];
      const today = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        months.push({ year: yyyy, month: d.getMonth() + 1, str: `${yyyy}-${mm}` });
      }

      const pastMonths = months.slice(0, 5);
      const currentMonth = months[5];
      const startDay = `${currentMonth.str}-01`;
      const endDay = `${currentMonth.str}-31`;

      let currentCogs = 0;
      let currentRev = 0;
      let currentMonthExpected = 0;

      try {
        const dashRes = await v2AuthFetch('/api/v2/analytics/dashboard', {
          headers: { 'x-company-id': cc },
        });
        if (dashRes.ok) {
          const dashData = await dashRes.json().catch(() => ({}));
          currentRev = Number(dashData.sales?.month_total || 0);
          currentCogs = Number(dashData.expenses?.month_total || 0);
        }
      } catch (err) {
        console.warn("[FINANCE_DASHBOARD_WARN] Analytics dashboard query failed:", err);
      }

      try {
        const stmtRes = await v2AuthFetch(`/api/v2/finance/statements?type=KPI&from=${startDay}&to=${endDay}`, {
          headers: { 'x-company-id': cc },
        });
        if (stmtRes.ok) {
          const stmtData = await stmtRes.json().catch(() => ({}));
          if (stmtData.pl_kpi) {
            if (!currentRev && stmtData.pl_kpi.revenue) currentRev = Number(stmtData.pl_kpi.revenue);
            if (!currentCogs && stmtData.pl_kpi.expense) currentCogs = Number(stmtData.pl_kpi.expense);
          }
          if (stmtData.cash_kpi?.balance) {
            currentMonthExpected = Number(stmtData.cash_kpi.balance);
          }
        }
      } catch (err) {
        console.warn("[FINANCE_DASHBOARD_WARN] Statements query failed:", err);
      }

      const monthlyData: Record<string, { rev: number; cog: number }> = {};
      pastMonths.forEach(m => { monthlyData[m.str] = { rev: 0, cog: 0 }; });
      monthlyData[currentMonth.str] = { rev: currentRev, cog: currentCogs };

      const chartData: MonthlyMargin[] = months.map(m => {
        const rev = monthlyData[m.str]?.rev || 0;
        const cog = monthlyData[m.str]?.cog || 0;
        const margin = rev > 0 ? Number(((rev - cog) / rev * 100).toFixed(1)) : 0;
        return {
          monthStr: m.str,
          month: t(`date.month.${m.month}`) || `${m.month}월`,
          revenue: rev,
          cogs: cog,
          margin: margin,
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
        netIncomeGrowthRate,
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
