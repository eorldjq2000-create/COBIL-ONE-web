"use client";
import React, { useEffect, useState } from 'react';
import { Calculator, Sparkles, BookOpen } from "lucide-react";
import Footer from '@/components/Footer';
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'; import { hasPermission } from '@/utils/permissions';
import FirstDataEmptyState from '@/components/common/FirstDataEmptyState';
import { useExpenseDashboard } from "@/hooks/useExpenseDashboard";
import { useFinanceDashboard } from "@/hooks/useFinanceDashboard";
import { useAuth } from "@/contexts/AuthContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useGuideTour } from "@/contexts/GuideTourContext";
import ExpenseSummaryCards from "@/components/finance/ExpenseSummaryCards";
import FinanceFormulasWidget from "@/components/finance/FinanceFormulasWidget";
import { FinanceSkeleton } from "./FinanceSkeleton";
import { NetIncomeCard } from "./NetIncomeCard";
import { GrossMarginCard } from "./GrossMarginCard";
import { ExpenseRiskCard } from "./ExpenseRiskCard";

const ExpenseCategoryPieChart = dynamic(() => import("@/components/finance/ExpenseCategoryPieChart"), {
  ssr: false,
  loading: () => <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm min-h-[280px] animate-pulse" />
});

export function FinanceClientWrapper() {
  const router = useRouter();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const { startTour, openManual } = useGuideTour();
  const { appUser } = useAuth();
  const { expenses, loading: expLoading } = useExpenseDashboard();
  const { marginData, expectedReceivables, netIncome, netIncomeGrowthRate, loading: dashLoading } = useFinanceDashboard();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab') || 'dashboard';
  const [, setMounted] = useState(false);

  const initialId = `finance-${tabParam}`;

  const handleStartFinanceTour = () => {
    startTour([
      {
        title: t("💰 스마트 회계 & 세무 1분 가이드"),
        description: t("실시간 전표 분개장, 매출/지출 및 부가세/원천세 세무 신고를 자동 집계하는 통합 재무 시스템입니다."),
        moduleKey: "finance",
      },
      {
        title: t("📈 당기순이익 & 매출 총이익 분석"),
        description: t("매출액에서 매출원가와 고정비/변동비 지출을 실시간 차감하여 정확한 순이익과 성장률을 도출합니다."),
        moduleKey: "finance",
      },
      {
        title: t("💧 30/60/90일 현금흐름(Cash Flow) 유동성 예측"),
        description: t("매출채권(수금)과 매입채무(지급)의 만기일자를 대조하여 향후 3개월간의 일자별 잉여 현금 잔고를 시뮬레이션합니다."),
        moduleKey: "finance",
      },
    ]);
  };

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

            <div className="flex items-center flex-wrap gap-2">
              <button
                type="button"
                onClick={handleStartFinanceTour}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                {t("✨ 회계 1분 투어 ?")}
              </button>

              <button
                type="button"
                onClick={() => openManual("finance")}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
              >
                <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
                {t("📖 회계 매뉴얼")}
              </button>
            </div>
          </div>
          <FirstDataEmptyState isEmpty={!expLoading && !dashLoading && !isDemoMode && expenses.length === 0 && (netIncome === 0 || !netIncome)}
            message={t('아직 입력된 전표가 없습니다')} actionLabel={t('첫 전표 입력')} href={`/${lang}/finance/journal-entries`}
            canCreate={hasPermission(appUser, 'canWriteFinance')} />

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
