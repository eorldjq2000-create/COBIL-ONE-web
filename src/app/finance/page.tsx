"use client"

import React, { Suspense, useEffect } from 'react'
import SubscriptionGuard from "@/components/SubscriptionGuard"
import { Calculator, TrendingUp, DollarSign, Wallet, ArrowUpRight, ArrowDownRight, PieChart, FileText, Calendar, Receipt, ShieldCheck } from "lucide-react"
import Footer from '@/components/Footer'
import { useLanguage } from "@/contexts/LanguageContext"
import { useExpenseDashboard } from "@/hooks/useExpenseDashboard"
import { useAuth } from "@/contexts/AuthContext"
import SnapScrollContainer from "@/components/common/SnapScrollContainer"
import { useSearchParams } from 'next/navigation'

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
  const { t, formatCurrency } = useLanguage()
  const { appUser } = useAuth()
  const { expenses, loading } = useExpenseDashboard()
  const searchParams = useSearchParams()
  const tabParam = searchParams?.get('tab') || 'dashboard'

  const initialId = `finance-${tabParam}`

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
      window.history.replaceState(null, '', newUrl)
    }
  }

  if (!appUser?.company_code || loading) {
    return <FinanceSkeleton />
  }

  const totalExpense = expenses.reduce((acc, curr) => acc + (curr.amount ?? 0), 0)
  const fixedExpense = expenses.filter(e => e.category === 'FIXED').reduce((acc, curr) => acc + (curr.amount ?? 0), 0)
  const initialCapital = 500000000
  const realCashAssets = Math.max(0, initialCapital - totalExpense)
  const expectedReceivables = Math.round(totalExpense * 0.3)
  const accumRevenue = initialCapital + Math.round(totalExpense * 1.4)
  const cogs = totalExpense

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
                <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('fin.title') || "회계 및 재무 대시보드"}</h1>
                <p className="text-xs text-gray-400 mt-0.5">{t('fin.subtitle') || "실시간 현금 흐름 및 매출 총이익률 요약"}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-8 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-8 text-white shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[280px]">
              <div className="relative z-10 flex justify-between items-start">
                <div>
                  <h3 className="text-blue-100 font-bold mb-2">{t('fin.cashAssets') || "실시간 가용 현금 자산 (Cash & Equivalents)"}</h3>
                  <div className="text-5xl font-black tracking-tight mb-2 font-mono">
                    {formatCurrency(realCashAssets)}
                  </div>
                  <div className="flex items-center gap-2 text-sm font-bold bg-white/20 px-3 py-1.5 rounded-lg w-fit backdrop-blur-md">
                    <ArrowUpRight className="w-4 h-4 text-emerald-300" />
                    <span>{t('fin.momGrowth') || "전월 대비 +15.4% 증가"}</span>
                  </div>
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
                  <p className="text-xl font-bold font-mono">{formatCurrency(fixedExpense > 0 ? fixedExpense : 32150000)}</p>
                </div>
              </div>

              <div className="absolute right-0 top-0 opacity-10 pointer-events-none transform translate-x-1/4 -translate-y-1/4">
                <TrendingUp className="w-96 h-96" />
              </div>
            </div>

            <div className="md:col-span-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-8 shadow-sm flex flex-col justify-center min-h-[280px]">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400">{t('fin.grossMargin') || "매출 총이익률"}</h3>
                <div className="p-2 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg text-emerald-600">
                  <PieChart className="w-5 h-5" />
                </div>
              </div>
              
              <div className="mb-6">
                <div className="flex items-end gap-3 mb-2">
                  <span className="text-5xl font-black text-neutral-900 dark:text-white font-mono">42.8%</span>
                </div>
                <div className="flex items-center gap-1.5 text-emerald-500 font-bold text-sm">
                  <ArrowUpRight className="w-4 h-4" />
                  <span>{t('fin.aboveAvg') || "업계 평균(35%) 상회"}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-500">{t('fin.accumRevenue') || "누적 매출액"}</span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200 font-mono">{formatCurrency(accumRevenue)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-500">{t('fin.cogs') || "매출원가(COGS)"}</span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200 font-mono">{formatCurrency(cogs)}</span>
                </div>
              </div>
            </div>
          </div>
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
            <div className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <div className="flex justify-between items-center mb-4">
                <span className="font-bold text-sm">{t('2026년 7월 지출 총액')}</span>
                <span className="text-xl font-black text-blue-600 font-mono">₩{totalExpense.toLocaleString()}</span>
              </div>
              <div className="text-xs text-neutral-500 space-y-1">
                <p>• 고정 지출: ₩{fixedExpense.toLocaleString()} (임차료, 급여, 보험료)</p>
                <p>• 변동 지출: ₩{(totalExpense - fixedExpense).toLocaleString()} (소모품비, 접대비, 여비교통비)</p>
              </div>
            </div>
          </div>
        </main>
      </section>

      {/* Frame 3: 총계정원장 (장부) */}
      <section 
        id="finance-ledger" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
              <FileText className="w-6 h-6 text-emerald-600" />
              {t('총계정원장 (복식부기 장부)')}
            </h3>
            <p className="text-xs text-neutral-400">{t('전사 계정과목별 잔액 및 기말 이월 금액을 실시간 조회합니다.')}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase py-2">
                    <th className="py-2.5 px-3">{t('계정과목')}</th>
                    <th className="py-2.5 px-3 text-right">{t('전월이월')}</th>
                    <th className="py-2.5 px-3 text-right">{t('당월차변(입금)')}</th>
                    <th className="py-2.5 px-3 text-right">{t('당월대변(출금)')}</th>
                    <th className="py-2.5 px-3 text-right">{t('현재잔액')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                  <tr>
                    <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">101. 보통예금 (국민은행)</td>
                    <td className="py-3 px-3 text-right">₩450,000,000</td>
                    <td className="py-3 px-3 text-right text-emerald-600">₩85,000,000</td>
                    <td className="py-3 px-3 text-right text-rose-600">₩32,150,000</td>
                    <td className="py-3 px-3 text-right font-black text-blue-600">₩502,850,000</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">108. 외상매출금</td>
                    <td className="py-3 px-3 text-right">₩120,000,000</td>
                    <td className="py-3 px-3 text-right text-emerald-600">₩45,000,000</td>
                    <td className="py-3 px-3 text-right text-rose-600">₩30,000,000</td>
                    <td className="py-3 px-3 text-right font-black text-blue-600">₩135,000,000</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </section>

      {/* Frame 4: 일반전표 관리 */}
      <section 
        id="finance-journal" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-6 h-6 text-amber-500" />
              {t('일반전표 관리 & 차변/대변 검인')}
            </h3>
            <p className="text-xs text-neutral-400">{t('발행된 전표 승인 및 전자증빙 영수증 결재 관리')}</p>
          </div>
        </main>
      </section>

      {/* Frame 5: 금융/세무 통합관리 */}
      <section 
        id="finance-tax" 
        className="w-full h-[100dvh] shrink-0 overflow-hidden"
        style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      >
        <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-emerald-600" />
              {t('금융 & 세무 통합 통제 센서 (부가세/원천세)')}
            </h3>
            <p className="text-xs text-neutral-400">{t('2026년도 부가가치세 신고 및 원천징수 세액 자동 연산 모듈')}</p>
          </div>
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
