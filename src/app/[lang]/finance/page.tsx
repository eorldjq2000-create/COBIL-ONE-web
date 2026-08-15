"use client";

import React, { Suspense, useEffect, useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Calculator } from "lucide-react";
import Footer from '@/components/Footer';
import { useLanguage } from "@/contexts/LanguageContext";
import { useExpenseDashboard } from "@/hooks/useExpenseDashboard";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { useAuth } from "@/contexts/AuthContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { useSearchParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';

import ExpenseSummaryCards from "@/components/finance/ExpenseSummaryCards";
import FinanceFormulasWidget from "@/components/finance/FinanceFormulasWidget";
import { FinanceSkeleton } from "./components/FinanceSkeleton";
import { NetIncomeCard } from "./components/NetIncomeCard";
import { GrossMarginCard } from "./components/GrossMarginCard";
import { ExpenseRiskCard } from "./components/ExpenseRiskCard";

const ExpenseCategoryPieChart = dynamic(() => import("@/components/finance/ExpenseCategoryPieChart"), {
  ssr: false,
  loading: () => <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm min-h-[280px] animate-pulse" />
});

function FinanceDashboardContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { expenses, loading: expLoading } = useExpenseDashboard();
  const { marginData, expectedReceivables, netIncome, netIncomeGrowthRate, loading: dashLoading } = useFinanceDashboard();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab') || 'dashboard';
  const [, setMounted] = useState(false);

  const initialId = `finance-${tabParam}`;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const targetId = `finance-${tabParam}`;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'auto' });
    }
  }, [tabParam]);

  const handleSnapChange = (id: string) => {
    const route = id.replace('finance-', '');
    const newUrl = route === 'dashboard' ? '/finance' : `/finance?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  if (!appUser?.company_code || expLoading || dashLoading) {
    return <FinanceSkeleton />;
  }

  const totalExpense = expenses.reduce((acc, curr) => acc + (curr.amount ?? 0), 0);
  const fixedExpense = expenses.filter((e) => e.category === 'FIXED').reduce((acc, curr) => acc + (curr.amount ?? 0), 0);
  const variableExpense = expenses.filter((e) => e.category === 'VARIABLE').reduce((acc, curr) => acc + (curr.amount ?? 0), 0);

  const expenseSummary = {
    grandTotal: totalExpense,
    fixedTotal: fixedExpense,
    fixedCount: expenses.filter((e) => e.category === 'FIXED').length,
    variableTotal: variableExpense,
    variableCount: expenses.filter((e) => e.category === 'VARIABLE').length,
  };
  const currentMonthLabel = new Date().toISOString().slice(0, 7);

  return (
    <SnapScrollContainer initialId={initialId} onSnapChange={handleSnapChange}>
      {/* Frame 1: 회계 & 재무 대시보드 */}
      <section 
        id="finance-dashboard" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-blue-600">
                <Calculator className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('fin.title') || "회계 및 세무 대시보드"}</h1>
                <p className="text-xs text-gray-400 mt-0.5">{t('fin.subtitle') || "실시간 현금 흐름 및 세무/지출 통합 요약"}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <NetIncomeCard
              netIncome={netIncome}
              netIncomeGrowthRate={netIncomeGrowthRate}
              expectedReceivables={expectedReceivables}
              fixedExpense={fixedExpense}
            />
            <GrossMarginCard marginData={marginData} />
          </div>

          <ExpenseSummaryCards summary={expenseSummary} monthLabel={currentMonthLabel} />

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-6">
              <ExpenseCategoryPieChart expenses={expenses} />
            </div>
            <ExpenseRiskCard totalExpense={totalExpense} fixedExpense={fixedExpense} />
          </div>
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 2: 재무/세무 계산기 */}
      <section 
        id="finance-calculators" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
          <FinanceFormulasWidget />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* 푸터 슬라이드 */}
      <section 
        id="finance-footer"
        className="w-full shrink-0 bg-gray-900"
        style={{ scrollSnapAlign: "end" }}
      >
        <Footer />
      </section>
    </SnapScrollContainer>
  );
}

export default function FinancePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<FinanceSkeleton />}>
        <FinanceDashboardContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
