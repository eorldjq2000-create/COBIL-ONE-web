"use client"

import dynamic from "next/dynamic"
import { BarChart3 } from "lucide-react"

// ssr: false 로 설정하여 Hydration 에러 방지
const SalesChart = dynamic(() => import("@/components/SalesChart"), { ssr: false })

export default function SalesPage() {
  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            매출 통계 차트
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            월별 및 일별 매출 현황을 한눈에 파악하세요.
          </p>
        </div>
      </header>

      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-emerald-100 dark:bg-emerald-900/50 rounded-full">
            <BarChart3 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
            2026년 월별 매출 추이
          </h2>
        </div>
        
        <div className="h-[400px] w-full">
          <SalesChart />
        </div>
      </section>
    </main>
  )
}
