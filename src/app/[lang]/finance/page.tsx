"use client"

import React, { Suspense, useEffect, useState } from 'react'
import SubscriptionGuard from "@/components/SubscriptionGuard"
import { Calculator, TrendingUp, Coins, Wallet, ArrowUpRight, ArrowDownRight, PieChart, FileText, Calendar, Receipt, ShieldCheck } from "lucide-react"
import Footer from '@/components/Footer'
import { useLanguage } from "@/contexts/LanguageContext"
import { useExpenseDashboard } from "@/hooks/useExpenseDashboard"
import { useAuth } from "@/contexts/AuthContext"
import SnapScrollContainer from "@/components/common/SnapScrollContainer"
import { useSearchParams, useRouter } from 'next/navigation'
import ExpenseCalendarTab from "@/components/finance/ExpenseCalendarTab"
import TaxRuleEngine from "@/components/finance/TaxRuleEngine"
import GeneralLedgerFrame from "@/components/finance/GeneralLedgerFrame"
import JournalEntriesFrame from "@/components/finance/JournalEntriesFrame"
import BudgetControlPage from '@/app/[lang]/finance/budget/page'
import CardsFallbackPage from '@/app/[lang]/finance/cards/page'
import VATManagementPage from '@/app/[lang]/finance/vat/page'
import dynamic from 'next/dynamic'

const ResponsiveLineChart = dynamic(
  () => import('recharts').then((mod) => {
    const { LineChart, Line, ResponsiveContainer, Tooltip } = mod;
    return function ChartWrapper({ data }: { data: any[] }) {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <Tooltip 
              contentStyle={{ backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
              itemStyle={{ color: '#059669', fontWeight: 'bold' }}
              labelStyle={{ display: 'none' }}
            />
            <Line type="monotone" dataKey="margin" stroke="#10b981" strokeWidth={3} dot={{ r: 3, fill: '#10b981', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      );
    };
  }),
  { ssr: false, loading: () => <div className="w-full h-full bg-neutral-100 dark:bg-neutral-800 animate-pulse rounded-xl" /> }
);

import { useFinanceDashboard } from "@/hooks/useFinanceDashboard"

import ExpenseCategoryPieChart from "@/components/finance/ExpenseCategoryPieChart"
import ExpenseSummaryCards from "@/components/finance/ExpenseSummaryCards"
import FinanceFormulasWidget from "@/components/finance/FinanceFormulasWidget"
import RentalAgingTracker from "@/components/finance/RentalAgingTracker"

function FinanceSkeleton() {
  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="h-16 bg-neutral-200 dark:bg-neutral-800 rounded-xl" />
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-8 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
        <div className="md:col-span-4 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
        <div className="md:col-span-12 h-64 bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
      </div>
    </div>
  )
}

function FinanceDashboardContent() {
  const router = useRouter()
  const { t, formatCurrency } = useLanguage()
  const { appUser } = useAuth()
  const { expenses, loading: expLoading } = useExpenseDashboard()
  const { marginData, expectedReceivables, accumRevenue, netIncome, netIncomeGrowthRate, loading: dashLoading } = useFinanceDashboard()
  const searchParams = useSearchParams()
  const tabParam = searchParams?.get('tab') || 'dashboard'
  const [mounted, setMounted] = useState(false)

  const initialId = `finance-${tabParam}`

  useEffect(() => {
    setMounted(true)
  }, [])

  // URL 탭 파라미터 변경 시 해당 스냅 섹션으로 즉시 점프
  useEffect(() => {
    const targetId = `finance-${tabParam}`
    const el = document.getElementById(targetId)
    if (el) {
      el.scrollIntoView({ behavior: 'auto' })
    }
  }, [tabParam])

  const handleSnapChange = (id: string) => {
    const route = id.replace('finance-', '')
    const newUrl = route === 'dashboard' ? '/finance' : `/finance?tab=${route}`
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  }

  if (!appUser?.company_code || expLoading || dashLoading) {
    return <FinanceSkeleton />
  }

  const totalExpense = expenses.reduce((acc, curr) => acc + (curr.amount ?? 0), 0)
  const fixedExpense = expenses.filter(e => e.category === 'FIXED').reduce((acc, curr) => acc + (curr.amount ?? 0), 0)
  const variableExpense = expenses.filter(e => e.category === 'VARIABLE').reduce((acc, curr) => acc + (curr.amount ?? 0), 0)

  const expenseSummary = {
    grandTotal: totalExpense,
    fixedTotal: fixedExpense,
    fixedCount: expenses.filter(e => e.category === 'FIXED').length,
    variableTotal: variableExpense,
    variableCount: expenses.filter(e => e.category === 'VARIABLE').length,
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
            <div className="md:col-span-8 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-8 text-white shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[280px]">
              <div className="relative z-10 flex justify-between items-start">
                <div>
                  <h3 className="text-blue-100 font-bold mb-2">{t('fin.netIncome') || "이번 달 누적 순수익 (Net Income)"}</h3>
                  <div className="text-5xl font-black tracking-tight mb-2 font-mono">
                    {formatCurrency(netIncome)}
                  </div>
                  {netIncomeGrowthRate !== null ? (
                    <div className={`flex items-center gap-2 text-sm font-bold bg-white/20 px-3 py-1.5 rounded-lg w-fit backdrop-blur-md`}>
                      {netIncomeGrowthRate >= 0 ? <ArrowUpRight className="w-4 h-4 text-emerald-300" /> : <ArrowDownRight className="w-4 h-4 text-pink-300" />}
                      <span>{t('fin.momGrowth') || "전월 대비"} {netIncomeGrowthRate >= 0 ? '+' : ''}{netIncomeGrowthRate.toFixed(1)}%</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm font-bold bg-white/20 px-3 py-1.5 rounded-lg w-fit backdrop-blur-md">
                      <span className="text-white">전월 마감 데이터 수집 중</span>
                    </div>
                  )}
                </div>
                <div className="bg-white/10 p-4 rounded-2xl backdrop-blur-sm">
                  <Wallet className="w-10 h-10 text-blue-100" />
                </div>
              </div>

              <div className="relative z-10 mt-8 grid grid-cols-2 gap-4">
                <div className="bg-white/10 p-4 rounded-2xl backdrop-blur-sm border border-white/10">
                  <p className="text-xs text-blue-200 mb-1">{t('fin.expectedRevenue') || "이번 달 예상 수입"}</p>
                  <p className="text-xl font-bold font-mono">{formatCurrency(expectedReceivables)}</p>
                </div>
                <div className="bg-white/10 p-4 rounded-2xl backdrop-blur-sm border border-white/10">
                  <p className="text-xs text-blue-200 mb-1">{t('fin.fixedExpenses') || "이번 달 확정 지출"}</p>
                  <p className="text-xl font-bold font-mono">{formatCurrency(fixedExpense)}</p>
                </div>
              </div>

              <div className="absolute right-0 top-0 opacity-10 pointer-events-none transform translate-x-1/4 -translate-y-1/4">
                <TrendingUp className="w-96 h-96" />
              </div>
            </div>

            <div className="md:col-span-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-8 shadow-sm flex flex-col justify-between min-h-[280px]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">{t('fin.grossMargin') || "매출 총이익률"}</h3>
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg text-emerald-600">
                    <PieChart className="w-5 h-5" />
                  </div>
                </div>
                
                <div className="mb-2">
                  <div className="flex items-end gap-3 mb-1">
                    <span className="text-4xl font-black text-neutral-900 dark:text-white font-mono">
                      {marginData.length > 0 ? marginData[marginData.length - 1].margin : 0}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-neutral-500 font-bold text-xs">
                    <span>{t('fin.aboveAvg') || "업계 평균(35%) 상회"}</span>
                  </div>
                </div>
              </div>

              <div className="w-full h-[80px] -ml-2">
                <ResponsiveLineChart data={marginData} />
              </div>
            </div>
          </div>

          <ExpenseSummaryCards summary={expenseSummary} monthLabel={currentMonthLabel} />

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-6">
              <ExpenseCategoryPieChart expenses={expenses} />
            </div>

            <div className="md:col-span-6 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between min-h-[280px]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
                    {t('fin.totalExpenseSummary') || "통합 지출 요약 & 리스크 관리"}
                  </h3>
                  <div className="p-2 bg-pink-50 dark:bg-pink-900/30 rounded-lg text-pink-600">
                    <Coins className="w-5 h-5" />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-2xl">
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                      {t('fin.totalMonthlyExpense') || "이번 달 총 발생 지출"}
                    </span>
                    <span className="text-lg font-black text-gray-900 dark:text-white font-mono">
                      {formatCurrency(totalExpense)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-2xl">
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                      {t('fin.fixedExpenseRatio') || "고정비 비중"}
                    </span>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                      {totalExpense > 0 ? ((fixedExpense / totalExpense) * 100).toFixed(1) : 0}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {t('fin.financialHealthStatus') || "재무 건전성 평가"}
                    </span>
                    <span className="text-xs font-extrabold px-2.5 py-1 bg-emerald-600 text-white rounded-full">
                      {t('fin.statusHealthy') || "양호 (Stable)"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 2: 지출 현황 (캘린더) */}
      <section 
        id="finance-expenses" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-6 h-6 text-indigo-600" />
              {t('지출 현황 및 증빙 캘린더')}
            </h3>
            <p className="text-xs text-neutral-400">{t('지속 발생 지출 항목 및 세무 가산세 룰 엔진이 바인딩된 월별 증빙 현황')}</p>
            <div className="mt-4">
              <ExpenseCalendarTab />
            </div>
          </div>
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 3: 총계정원장 (장부) */}
      <section 
        id="finance-ledger" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <GeneralLedgerFrame />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 4: 일반전표 관리 */}
      <section 
        id="finance-journal" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <JournalEntriesFrame />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 5: 금융/세무 통합관리 */}
      <section 
        id="finance-tax" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <TaxRuleEngine />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 6: 예산 관리 */}
      <section 
        id="finance-budget" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
          <BudgetControlPage />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 7: 법인카드 관리 */}
      <section 
        id="finance-cards" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
          <CardsFallbackPage />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      {/* Frame 8: 부가세 신고 */}
      <section 
        id="finance-vat" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
          <VATManagementPage />
          <div className="h-[200px] shrink-0 w-full" />
        </main>
      </section>

      
      {/* Frame: 재무/세무 계산기 */}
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
      
      {/* Frame: 렌탈/채권 소멸시효 */}
      <section 
        id="finance-rental-aging" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
          <RentalAgingTracker />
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
  )
}

export default function FinancePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<FinanceSkeleton />}>
        <FinanceDashboardContent />
      </Suspense>
    </SubscriptionGuard>
  )
}
